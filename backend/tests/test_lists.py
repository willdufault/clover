from collections.abc import Callable

import pytest
from mypy_boto3_dynamodb.service_resource import Table

from handlers import build_changes
from schema import BATCH_MAX, LIST_NAME_MAX, USER_LIMITS
from tests.helpers import create_item, get_meta_version


def test_create_and_get(call: Callable, mock_table: Table) -> None:
    status, body = call("POST /lists", {"name": "🏠 Home", "order": 0})
    task_list = body["lists"][0]

    assert body == {"lists": [task_list], "tasks": [], "steps": []}
    assert status == 201
    assert task_list == {"id": task_list["id"], "name": "🏠 Home", "order": 0}
    assert "Item" in mock_table.get_item(Key={"PK": "user-1", "SK": f"LIST#{task_list['id']}"})
    assert call("GET /data")[1]["lists"] == [task_list]


def test_create_validation(call: Callable) -> None:
    assert call("POST /lists", {"order": 0})[0] == 400
    assert call("POST /lists", {"name": " ", "order": 0})[0] == 400
    assert call("POST /lists", {"name": "x" * (LIST_NAME_MAX + 1), "order": 0})[0] == 400
    assert call("POST /lists", {"name": "a", "emoji": "x", "order": 0})[0] == 400
    assert call("POST /lists", {"name": "x" * LIST_NAME_MAX, "order": 0})[0] == 201


def test_user_limit(call: Callable) -> None:
    for index in range(USER_LIMITS["LIST"]):
        assert call("POST /lists", {"name": f"L{index}", "order": 0})[0] == 201

    assert call("POST /lists", {"name": "too many", "order": 0})[0] == 409


def test_create_over_limit_after_stale_read_is_409(call: Callable, race: Callable) -> None:
    for index in range(USER_LIMITS["LIST"] - 1):
        call("POST /lists", {"name": f"L{index}", "order": 0})

    race(lambda: call("POST /lists", {"name": "concurrent", "order": 0}))

    assert call("POST /lists", {"name": "too many", "order": 0}) == (409, {"error": "List limit reached"})
    assert len(call("GET /data")[1]["lists"]) == USER_LIMITS["LIST"]


def test_delete_after_stale_read_retries(call: Callable, race: Callable) -> None:
    first_list = create_item(call, "POST /lists", {"name": "A", "order": 0})
    second_list = create_item(call, "POST /lists", {"name": "B", "order": 0})
    call("POST /tasks", {"title": "T", "listId": first_list["id"], "order": 0})

    def concurrent() -> None:
        call("DELETE /lists", {"ids": [first_list["id"]]})
        call("POST /tasks", {"title": "New", "listId": second_list["id"], "order": 0})

    race(concurrent)

    assert call("DELETE /lists", {"ids": [first_list["id"], second_list["id"]]})[0] == 200
    assert call("GET /data")[1] == {"lists": [], "tasks": [], "steps": []}


def test_delete_with_step_added_after_read_removes_step(call: Callable, mock_table: Table, race: Callable) -> None:
    task_list = create_item(call, "POST /lists", {"name": "A", "order": 0})
    task = create_item(call, "POST /tasks", {"title": "T", "listId": task_list["id"], "order": 0})
    race(lambda: call("POST /steps", {"title": "S", "taskId": task["id"], "order": 0}))

    assert call("DELETE /lists", {"ids": [task_list["id"]]})[0] == 200
    assert [item["SK"] for item in mock_table.scan()["Items"] if item["SK"] != "META"] == []


def test_update_does_not_bump_meta(call: Callable, mock_table: Table) -> None:
    task_list = create_item(call, "POST /lists", {"name": "A", "order": 0})
    version = get_meta_version(mock_table)

    assert call("PATCH /lists", [{"id": task_list["id"], "name": "B"}])[0] == 200
    assert get_meta_version(mock_table) == version


def test_update(call: Callable) -> None:
    task_list = create_item(call, "POST /lists", {"name": "A", "order": 0})

    assert call("PATCH /lists", [{"id": task_list["id"], "name": "B"}]) == (
        200,
        build_changes(lists=[{"id": task_list["id"], "name": "B", "order": 0}]),
    )

    assert call("PATCH /lists", [{"id": task_list["id"], "name": ""}])[0] == 400
    assert call("PATCH /lists", [{"id": task_list["id"], "name": "x" * (LIST_NAME_MAX + 1)}])[0] == 400
    assert call("PATCH /lists", [{"id": "missing", "name": "B"}])[0] == 404


def test_update_many(call: Callable) -> None:
    first_list = create_item(call, "POST /lists", {"name": "A", "order": 0})
    second_list = create_item(call, "POST /lists", {"name": "B", "order": 0})

    status, body = call("PATCH /lists", [{"id": second_list["id"], "name": "B2"}, {"id": first_list["id"]}])

    assert status == 200
    assert body == build_changes(lists=[{**second_list, "name": "B2"}, first_list])


def test_update_all_or_nothing(call: Callable) -> None:
    first_list = create_item(call, "POST /lists", {"name": "A", "order": 0})
    second_list = create_item(call, "POST /lists", {"name": "B", "order": 0})

    bad_id = [{"id": first_list["id"], "name": "X"}, {"id": "missing", "name": "Y"}]
    assert call("PATCH /lists", bad_id)[0] == 404

    bad_field = [{"id": first_list["id"], "name": "X"}, {"id": second_list["id"], "name": ""}]
    assert call("PATCH /lists", bad_field)[0] == 400

    assert call("GET /data")[1]["lists"] == [first_list, second_list]


def test_update_body_validation(call: Callable) -> None:
    task_list = create_item(call, "POST /lists", {"name": "A", "order": 0})

    assert call("PATCH /lists", [])[0] == 400
    assert call("PATCH /lists", {"id": task_list["id"], "name": "B"})[0] == 400
    assert call("PATCH /lists", [{"name": "B"}])[0] == 400
    assert call("PATCH /lists", [{"id": 1, "name": "B"}])[0] == 400
    assert call("PATCH /lists", [{"id": task_list["id"]}, {"id": task_list["id"], "name": "B"}])[0] == 400
    assert call("PATCH /lists", [{"id": task_list["id"]}] * (BATCH_MAX + 1))[0] == 400


def test_delete_cascades(call: Callable) -> None:
    first_list = create_item(call, "POST /lists", {"name": "A", "order": 0})
    second_list = create_item(call, "POST /lists", {"name": "B", "order": 0})
    keep = create_item(call, "POST /lists", {"name": "Keep", "order": 0})
    first_task = create_item(call, "POST /tasks", {"title": "T", "listId": first_list["id"], "order": 0})
    second_task = create_item(call, "POST /tasks", {"title": "T", "listId": second_list["id"], "order": 0})
    first_step = create_item(call, "POST /steps", {"title": "S", "taskId": first_task["id"], "order": 0})
    second_step = create_item(call, "POST /steps", {"title": "S", "taskId": second_task["id"], "order": 0})
    other = create_item(call, "POST /tasks", {"title": "Other", "order": 0})

    assert call("DELETE /lists", {"ids": [first_list["id"], second_list["id"]]}) == (
        200,
        build_changes(
            lists=[first_list["id"], second_list["id"]],
            tasks=[first_task["id"], second_task["id"]],
            steps=[first_step["id"], second_step["id"]],
        ),
    )
    assert call("GET /data")[1] == {"lists": [keep], "tasks": [other], "steps": []}
    assert call("DELETE /lists", {"ids": [first_list["id"]]}) == (200, build_changes())


def test_delete_body_validation(call: Callable) -> None:
    first_list = create_item(call, "POST /lists", {"name": "A", "order": 0})

    assert call("DELETE /lists")[0] == 400
    assert call("DELETE /lists", {"ids": []})[0] == 400
    assert call("DELETE /lists", {"ids": [first_list["id"], first_list["id"]]})[0] == 400
    assert call("DELETE /lists", {"ids": [1]})[0] == 400
    assert call("DELETE /lists", {"ids": [str(index) for index in range(BATCH_MAX + 1)]})[0] == 400
    assert call("DELETE /lists", [first_list["id"]])[0] == 400
    assert call("GET /data")[1]["lists"] == [first_list]


def test_delete_goes_parents_first(call: Callable, mock_table: Table, monkeypatch: pytest.MonkeyPatch) -> None:
    task_list = create_item(call, "POST /lists", {"name": "A", "order": 0})
    task = create_item(call, "POST /tasks", {"title": "T", "listId": task_list["id"], "order": 0})
    call("POST /steps", {"taskId": task["id"], "title": "S", "order": 0})

    delete_order = []
    client = mock_table.meta.client
    batch_write_item = client.batch_write_item
    transact_write_items = client.transact_write_items

    def record_batch(RequestItems: dict) -> object:
        delete_order.extend(request["DeleteRequest"]["Key"]["SK"].split("#")[0] for request in RequestItems["test"])
        return batch_write_item(RequestItems=RequestItems)

    def record_transact(TransactItems: list) -> object:
        delete_order.extend(
            transact_item["Delete"]["Key"]["SK"].split("#")[0]
            for transact_item in TransactItems
            if "Delete" in transact_item
        )
        return transact_write_items(TransactItems=TransactItems)

    monkeypatch.setattr(client, "batch_write_item", record_batch)
    monkeypatch.setattr(client, "transact_write_items", record_transact)

    assert call("DELETE /lists", {"ids": [task_list["id"]]})[0] == 200
    assert delete_order == ["LIST", "TASK", "STEP"]


def test_id_only_update_skips_transaction(call: Callable, mock_table: Table, monkeypatch: pytest.MonkeyPatch) -> None:
    task_list = create_item(call, "POST /lists", {"name": "A", "order": 0})
    calls = []
    monkeypatch.setattr(mock_table.meta.client, "transact_write_items", lambda **kwargs: calls.append(kwargs))

    assert call("PATCH /lists", [{"id": task_list["id"]}]) == (200, build_changes(lists=[task_list]))
    assert calls == []


def test_order(call: Callable) -> None:
    assert call("POST /lists", {"name": "A"}) == (400, {"error": "Missing order"})

    first_list = create_item(call, "POST /lists", {"name": "A", "order": 5})
    second_list = create_item(call, "POST /lists", {"name": "B", "order": -3})
    assert (first_list["order"], second_list["order"]) == (5, -3)

    body = [{"id": first_list["id"], "order": 1}, {"id": second_list["id"], "order": 2}]
    assert call("PATCH /lists", body) == (
        200,
        build_changes(lists=[{**first_list, "order": 1}, {**second_list, "order": 2}]),
    )
    assert [task_list["order"] for task_list in call("GET /data")[1]["lists"]] == [1, 2]
