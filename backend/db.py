import os
import random
import time
import uuid
from collections.abc import Collection, Iterable
from decimal import Decimal

import boto3
from boto3.dynamodb.conditions import Key
from botocore.config import Config
from botocore.exceptions import ClientError

from api import ApiError, StaleError

table = boto3.resource("dynamodb", config=Config(retries={"mode": "standard"})).Table(os.environ["TABLE_NAME"])

RETRY_ATTEMPTS = 3
RETRY_BASE_DELAY = 0.05
RETRY_JITTER = 0.05
KEY_FIELDS = ("PK", "SK")


def build_key(user_id: str, kind: str, item_id: str) -> dict:
    return {"PK": user_id, "SK": f"{kind}#{item_id}"}


def get_key(item: dict) -> dict:
    return {"PK": item["PK"], "SK": item["SK"]}


def get_kind(item: dict) -> str:
    return item["SK"].split("#", 1)[0]


def get_id(item: dict) -> str:
    return item["SK"].split("#", 1)[1]


def serialize_item(item: dict) -> dict:
    data = {k: int(v) if isinstance(v, Decimal) else v for k, v in item.items() if k not in KEY_FIELDS}
    return {"id": get_id(item), **data}


def load_user_items(user_id: str) -> list:
    return table.query(KeyConditionExpression=Key("PK").eq(user_id), ConsistentRead=True)["Items"]


def get_by_ids(items: list, kind: str, ids: list) -> dict:
    found = {get_id(item): item for item in items if get_kind(item) == kind}
    if any(item_id not in found for item_id in ids):
        raise ApiError(404, f"{kind.capitalize()} not found")

    return {item_id: found[item_id] for item_id in ids}


def filter_by_ids(items: list, kind: str, ids: Collection) -> list:
    return [i for i in items if get_kind(i) == kind and get_id(i) in ids]


def filter_children(items: list, kind: str, parent_field: str, parent_ids: Collection) -> list:
    return [i for i in items if get_kind(i) == kind and i[parent_field] in parent_ids]


def find_orphan_steps(items: list) -> list:
    task_ids = {get_id(i) for i in items if get_kind(i) == "TASK"}
    return [i for i in items if get_kind(i) == "STEP" and i["taskId"] not in task_ids]


def build_bump(user_id: str, items: list) -> dict:
    seen = next((i["version"] for i in items if i["SK"] == "META"), 0)
    return {
        "Update": {
            "TableName": table.name,
            "Key": {"PK": user_id, "SK": "META"},
            "UpdateExpression": "SET version = if_not_exists(version, :zero) + :one",
            "ConditionExpression": "attribute_not_exists(PK) OR version = :seen",
            "ExpressionAttributeValues": {":zero": 0, ":one": 1, ":seen": seen},
        }
    }


def sleep_backoff(attempt: int) -> None:
    time.sleep(RETRY_BASE_DELAY * 2**attempt + random.uniform(0, RETRY_JITTER))


# Overlapping writes to the same item (e.g. two quick edits to one task) cancel
# the transaction with TransactionConflict, and AWS SDKs don't retry it. Retry
# with exponential backoff, plus jitter so colliding requests don't retry in sync.
def transact(writes: list) -> None:
    for attempt in range(RETRY_ATTEMPTS):
        try:
            table.meta.client.transact_write_items(TransactItems=writes)
            return
        except ClientError as e:
            reasons = [r.get("Code") for r in e.response.get("CancellationReasons", [])]
            for write, reason in zip(writes, reasons, strict=False):
                if reason == "ConditionalCheckFailed":
                    key = write["Update"]["Key"]
                    if key["SK"] == "META":
                        raise StaleError() from e
                    raise ApiError(404, f"{get_kind(key).capitalize()} not found") from e

            if "TransactionConflict" not in reasons:
                raise

            if attempt == RETRY_ATTEMPTS - 1:
                raise ApiError(409, "Concurrent update") from e

            sleep_backoff(attempt)


def create(user_id: str, kind: str, data: dict, items: list) -> dict:
    item = {**build_key(user_id, kind, str(uuid.uuid7())), **data}
    transact([{"Put": {"TableName": table.name, "Item": item}}, build_bump(user_id, items)])
    return serialize_item(item)


def build_update(user_id: str, kind: str, item_id: str, data: dict) -> dict:
    return {
        "Update": {
            "TableName": table.name,
            "Key": build_key(user_id, kind, item_id),
            "UpdateExpression": "SET " + ", ".join(f"#{k} = :{k}" for k in data),
            "ExpressionAttributeNames": {f"#{k}": k for k in data},
            "ExpressionAttributeValues": {f":{k}": v for k, v in data.items()},
            "ConditionExpression": "attribute_exists(PK)",
        }
    }


def update_atomic(user_id: str, kind: str, patches: list, items: list, extra_writes: Iterable = ()) -> list:
    found = get_by_ids(items, kind, [i for i, _ in patches])
    writes = list(extra_writes) + [build_update(user_id, kind, item_id, data) for item_id, data in patches if data]

    if writes:
        transact(writes)

    return [serialize_item({**found[i], **data}) for i, data in patches]


def update_existing(user_id: str, kind: str, item_ids: list, data: dict) -> list:
    updated = []

    for item_id in item_ids:
        update = build_update(user_id, kind, item_id, data)["Update"]

        for attempt in range(RETRY_ATTEMPTS):
            try:
                result = table.update_item(**update, ReturnValues="ALL_NEW")
            except ClientError as e:
                error_code = e.response["Error"]["Code"]
                if error_code == "ConditionalCheckFailedException":
                    break

                if error_code != "TransactionConflictException":
                    raise

                if attempt == RETRY_ATTEMPTS - 1:
                    raise ApiError(409, "Concurrent update") from e

                sleep_backoff(attempt)
            else:
                updated.append(serialize_item(result["Attributes"]))
                break

    return updated


def delete(*groups: list) -> None:
    for items in groups:
        with table.batch_writer(overwrite_by_pkeys=["PK", "SK"]) as batch:
            for item in items:
                batch.delete_item(Key=get_key(item))


# Parents go first with the META bump, so the children read is current when they
# commit and no new child can be added after. A crash before the children are
# deleted orphans them; DELETE /steps sweeps orphan steps. Restarting a recurring
# task follows the same order: the task commits first, then its steps reopen.
def delete_parents(user_id: str, items: list, parents: list, *child_groups: list) -> None:
    deletes = [{"Delete": {"TableName": table.name, "Key": get_key(p)}} for p in parents]
    transact([build_bump(user_id, items), *deletes])
    delete(*child_groups)
