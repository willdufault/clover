import json
import os
import re
from collections.abc import Callable
from datetime import date

from api import ApiError, parse_body, parse_json


def load_shared(name: str) -> dict:
    with open(os.path.join(os.path.dirname(__file__), "shared", name)) as f:
        return json.load(f)


LIMITS = load_shared("limits.json")
ENUMS = load_shared("enums.json")
USER_LIMITS = {
    "LIST": LIMITS["lists_per_user"],
    "TASK": LIMITS["tasks_per_user"],
    "STEP": LIMITS["steps_per_user"],
}
TASKS_PER_LIST = LIMITS["tasks_per_list"]
STEPS_PER_TASK = LIMITS["steps_per_task"]
LIST_NAME_MAX = LIMITS["list_name_max"]
TITLE_MAX = LIMITS["title_max"]
# DynamoDB transactions cap at 100 actions and the META bump takes one slot.
BATCH_MAX = LIMITS["batch_max"]


def check_ids(ids: object) -> list:
    if not (
        isinstance(ids, list)
        and 1 <= len(ids) <= BATCH_MAX
        and all(isinstance(i, str) for i in ids)
        and len(set(ids)) == len(ids)
    ):
        raise ApiError(400, f"IDs must be 1-{BATCH_MAX} unique strings")

    return ids


def parse_ids(event: dict) -> list:
    return check_ids(parse_body(event).get("ids"))


def parse_today(event: dict) -> date:
    today = (event.get("queryStringParameters") or {}).get("today")
    if today is None or not is_optional_date(today):
        raise ApiError(400, "Invalid today")

    return date.fromisoformat(today)


def parse_patches(event: dict, fields: dict) -> list:
    body = parse_json(event)
    if not isinstance(body, list) or not all(isinstance(p, dict) for p in body):
        raise ApiError(400, "Body must be an array of objects")

    check_ids([p.get("id") for p in body])
    return [(p["id"], validate(fields, {k: v for k, v in p.items() if k != "id"}, is_partial=True)) for p in body]


REQUIRED = object()
DATE_PATTERN = r"[0-9]{4}-[0-9]{2}-[0-9]{2}"


def make_text_check(max_len: int) -> Callable:
    return lambda v: isinstance(v, str) and v.strip() != "" and len(v) <= max_len


def make_enum_check(*options: str | None) -> Callable:
    return lambda v: v in options


def is_bool(v: object) -> bool:
    return isinstance(v, bool)


def is_str(v: object) -> bool:
    return isinstance(v, str)


def is_int32(v: object) -> bool:
    return type(v) is int and -(2**31) <= v < 2**31


def is_optional_str(v: object) -> bool:
    return v is None or isinstance(v, str)


def is_optional_date(v: object) -> bool:
    if v is None:
        return True

    if not isinstance(v, str):
        return False

    if not re.fullmatch(DATE_PATTERN, v):
        return False

    try:
        date.fromisoformat(v)
        return True
    except ValueError:
        return False


LIST_FIELDS = {"name": (make_text_check(LIST_NAME_MAX), REQUIRED), "order": (is_int32, REQUIRED)}
TASK_FIELDS = {
    "title": (make_text_check(TITLE_MAX), REQUIRED),
    "stage": (make_enum_check(*ENUMS["stages"]), "open"),
    "due": (is_optional_date, None),
    "repeat": (make_enum_check(None, *ENUMS["repeat_frequencies"]), None),
    "priority": (make_enum_check(*ENUMS["priorities"]), "medium"),
    "isAddedToToday": (is_bool, False),
    "listId": (is_optional_str, None),
    "order": (is_int32, REQUIRED),
}
STEP_FIELDS = {
    "taskId": (is_str, REQUIRED),
    "title": (make_text_check(TITLE_MAX), REQUIRED),
    "stage": (make_enum_check(*ENUMS["stages"]), "open"),
    "order": (is_int32, REQUIRED),
}
STEP_EDITABLE_FIELDS = {k: v for k, v in STEP_FIELDS.items() if k != "taskId"}


def validate(fields: dict, body: dict, is_partial: bool = False) -> dict:
    for name in body:
        if name not in fields:
            raise ApiError(400, f"Unknown field: {name}")

    data = {}
    for name, (check, default) in fields.items():
        if name in body:
            if not check(body[name]):
                raise ApiError(400, f"Invalid {name}")
            data[name] = body[name]
        elif not is_partial:
            if default is REQUIRED:
                raise ApiError(400, f"Missing {name}")
            data[name] = default

    return data
