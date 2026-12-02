from typing import Unpack

import pytest
from botocore.exceptions import ClientError
from mypy_boto3_dynamodb.service_resource import Table
from mypy_boto3_dynamodb.type_defs import UpdateItemInputTableUpdateItemTypeDef

import db
from api import ApiError


def build_put(mock_table: Table) -> dict:
    return {"Put": {"TableName": mock_table.name, "Item": {"PK": "user-1", "SK": "LIST#a"}}}


def build_cancelled_error(code: str) -> ClientError:
    return ClientError(
        {"Error": {"Code": "TransactionCanceledException"}, "CancellationReasons": [{"Code": code}]},
        "TransactWriteItems",
    )


def test_transaction_conflict_is_retried(mock_table: Table, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(db.time, "sleep", lambda seconds: None)
    real = mock_table.meta.client.transact_write_items
    failures = [build_cancelled_error("TransactionConflict")]

    def fail_once(TransactItems: list) -> object:
        if failures:
            raise failures.pop()
        return real(TransactItems=TransactItems)

    monkeypatch.setattr(mock_table.meta.client, "transact_write_items", fail_once)

    db.transact([build_put(mock_table)])
    assert "Item" in mock_table.get_item(Key={"PK": "user-1", "SK": "LIST#a"})


def test_transaction_conflict_gives_up_with_409(mock_table: Table, monkeypatch: pytest.MonkeyPatch) -> None:
    sleeps = []
    monkeypatch.setattr(db.time, "sleep", sleeps.append)

    def always_fail(TransactItems: list) -> None:
        raise build_cancelled_error("TransactionConflict")

    monkeypatch.setattr(mock_table.meta.client, "transact_write_items", always_fail)

    with pytest.raises(ApiError) as error_info:
        db.transact([build_put(mock_table)])
    assert (error_info.value.status, error_info.value.message) == (409, "Concurrent update")
    assert len(sleeps) == 2
    bases = [db.RETRY_BASE_DELAY * 2**attempt for attempt in range(2)]
    for base, slept in zip(bases, sleeps, strict=True):
        assert base <= slept <= base + db.RETRY_JITTER


def test_transaction_other_error_is_raised_without_retry(mock_table: Table, monkeypatch: pytest.MonkeyPatch) -> None:
    sleeps = []
    monkeypatch.setattr(db.time, "sleep", sleeps.append)

    def always_fail(TransactItems: list) -> None:
        raise build_cancelled_error("ValidationError")

    monkeypatch.setattr(mock_table.meta.client, "transact_write_items", always_fail)

    with pytest.raises(ClientError):
        db.transact([build_put(mock_table)])
    assert sleeps == []


def test_update_each_skips_missing_items(mock_table: Table) -> None:
    mock_table.put_item(Item={"PK": "user-1", "SK": "STEP#a", "stage": "done"})
    assert db.update_existing("user-1", "STEP", ["gone", "a"], {"stage": "open"}) == [{"id": "a", "stage": "open"}]
    assert mock_table.scan()["Items"] == [{"PK": "user-1", "SK": "STEP#a", "stage": "open"}]


def build_update_error(code: str) -> ClientError:
    return ClientError({"Error": {"Code": code}}, "UpdateItem")


def test_update_existing_conflict_is_retried(mock_table: Table, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(db.time, "sleep", lambda seconds: None)
    mock_table.put_item(Item={"PK": "user-1", "SK": "STEP#a", "stage": "done"})
    real = mock_table.update_item
    failures = [build_update_error("TransactionConflictException")]

    def fail_once(**kwargs: Unpack[UpdateItemInputTableUpdateItemTypeDef]) -> object:
        if failures:
            raise failures.pop()
        return real(**kwargs)

    monkeypatch.setattr(mock_table, "update_item", fail_once)

    assert db.update_existing("user-1", "STEP", ["a"], {"stage": "open"}) == [{"id": "a", "stage": "open"}]
    assert mock_table.scan()["Items"] == [{"PK": "user-1", "SK": "STEP#a", "stage": "open"}]


def test_update_existing_conflict_gives_up_with_409(mock_table: Table, monkeypatch: pytest.MonkeyPatch) -> None:
    sleeps = []
    monkeypatch.setattr(db.time, "sleep", sleeps.append)

    def always_fail(**kwargs: object) -> None:
        raise build_update_error("TransactionConflictException")

    monkeypatch.setattr(mock_table, "update_item", always_fail)

    with pytest.raises(ApiError) as error_info:
        db.update_existing("user-1", "STEP", ["a"], {"stage": "open"})
    assert (error_info.value.status, error_info.value.message) == (409, "Concurrent update")
    assert len(sleeps) == 2
