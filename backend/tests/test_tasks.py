from collections.abc import Callable

import pytest
from mypy_boto3_dynamodb.service_resource import Table

from handlers import build_changes
from schema import BATCH_MAX, TASKS_PER_LIST, TITLE_MAX, USER_LIMITS
from tests.helpers import create_item, fill_list, get_meta_version


def test_create_defaults(call: Callable) -> None:
    status, body = call("POST /tasks", {"title": "T", "order": 0})
    task = body["tasks"][0]

    assert status == 201
    assert task == {
        "id": task["id"],
        "title": "T",
        "stage": "open",
        "due": None,
        "repeat": None,
        "priority": None,
        "isAddedToToday": False,
        "listId": None,
        "order": 0,
        "repeatDay": None,
        "isRepeatEndOfMonth": None,
    }


def test_create_all_fields(call: Callable) -> None:
    task_list = create_item(call, "POST /lists", {"name": "A", "order": 0})
    body = {
        "title": "T",
        "stage": "waiting",
        "due": "2026-12-01",
        "repeat": "weekly",
        "priority": "high",
        "isAddedToToday": True,
        "listId": task_list["id"],
        "order": 4,
    }

    status, response = call("POST /tasks", body)
    task = response["tasks"][0]

    assert status == 201
    assert task == {"id": task["id"], **body, "repeatDay": 1, "isRepeatEndOfMonth": False}


def test_create_validation(call: Callable) -> None:
    assert call("POST /tasks", {"order": 0})[0] == 400
    assert call("POST /tasks", {"title": "x" * (TITLE_MAX + 1), "order": 0})[0] == 400
    assert call("POST /tasks", {"title": "T", "stage": "nope", "order": 0})[0] == 400
    assert call("POST /tasks", {"title": "T", "priority": "urgent", "order": 0})[0] == 400
    assert call("POST /tasks", {"title": "T", "priority": "medium", "order": 0})[0] == 400
    assert call("POST /tasks", {"title": "T", "due": "tomorrow", "order": 0})[0] == 400
    assert call("POST /tasks", {"title": "T", "due": "2024-W01-1", "order": 0})[0] == 400
    assert call("POST /tasks", {"title": "T", "isAddedToToday": "yes", "order": 0})[0] == 400
    assert call("POST /tasks", {"title": "T", "listId": 5, "order": 0})[0] == 400
    assert call("POST /tasks", {"title": "T", "listId": "missing", "order": 0})[0] == 404
    assert call("POST /tasks", {"title": "x" * TITLE_MAX, "order": 0})[0] == 201


def test_list_limit(call: Callable) -> None:
    task_list = create_item(call, "POST /lists", {"name": "A", "order": 0})

    for index in range(TASKS_PER_LIST):
        assert call("POST /tasks", {"title": f"T{index}", "listId": task_list["id"], "order": 0})[0] == 201

    assert call("POST /tasks", {"title": "x", "listId": task_list["id"], "order": 0})[0] == 409
    assert call("POST /tasks", {"title": "unassigned", "order": 0})[0] == 201


def test_user_limit(call: Callable) -> None:
    for index in range(USER_LIMITS["TASK"]):
        assert call("POST /tasks", {"title": f"T{index}", "order": 0})[0] == 201

    assert call("POST /tasks", {"title": "x", "order": 0})[0] == 409


def test_update(call: Callable) -> None:
    task = create_item(call, "POST /tasks", {"title": "T", "order": 0})
    other = create_item(call, "POST /tasks", {"title": "O", "order": 0})
    body = [
        {"id": task["id"], "stage": "done", "due": "2026-01-02"},
        {"id": other["id"], "priority": "high"},
    ]

    status, updated = call("PATCH /tasks", body)

    assert status == 200
    assert updated == build_changes(
        tasks=[
            {**task, "stage": "done", "due": "2026-01-02"},
            {**other, "priority": "high"},
        ]
    )

    status, cleared = call("PATCH /tasks", [{"id": other["id"], "priority": None}])
    assert (status, cleared["tasks"][0]["priority"]) == (200, None)

    assert call("PATCH /tasks", [{"id": task["id"], "stage": "x"}])[0] == 400
    assert call("PATCH /tasks", [{"id": task["id"], "priority": "medium"}])[0] == 400
    assert call("PATCH /tasks", [{"id": "missing", "title": "T"}])[0] == 404
    assert call("PATCH /tasks", [{"id": task["id"], "title": "x" * (TITLE_MAX + 1)}])[0] == 400


def test_update_move_checks_list(call: Callable) -> None:
    full = create_item(call, "POST /lists", {"name": "Full", "order": 0})
    fill_list(call, full["id"], TASKS_PER_LIST)
    task = create_item(call, "POST /tasks", {"title": "T", "order": 0})

    assert call("PATCH /tasks", [{"id": task["id"], "listId": "missing"}]) == (
        404,
        {"error": "List not found"},
    )
    assert call("PATCH /tasks", [{"id": task["id"], "listId": full["id"]}]) == (
        409,
        {"error": "List is full"},
    )

    other = create_item(call, "POST /lists", {"name": "Other", "order": 0})
    status, moved = call("PATCH /tasks", [{"id": task["id"], "listId": other["id"]}])
    assert (status, moved["tasks"][0]["listId"]) == (200, other["id"])
    status, moved = call("PATCH /tasks", [{"id": task["id"], "listId": None}])
    assert (status, moved["tasks"][0]["listId"]) == (200, None)


def test_update_batch_move_overflow(call: Callable) -> None:
    target = create_item(call, "POST /lists", {"name": "Target", "order": 0})
    fill_list(call, target["id"], TASKS_PER_LIST - 1)
    first_task = create_item(call, "POST /tasks", {"title": "A", "order": 0})
    second_task = create_item(call, "POST /tasks", {"title": "B", "order": 0})

    body = [{"id": first_task["id"], "listId": target["id"]}, {"id": second_task["id"], "listId": target["id"]}]
    assert call("PATCH /tasks", body)[0] == 409

    tasks = {task["id"]: task for task in call("GET /data")[1]["tasks"]}
    assert tasks[first_task["id"]] == first_task
    assert tasks[second_task["id"]] == second_task

    inside = next(task for task in tasks.values() if task["listId"] == target["id"])
    status, _ = call("PATCH /tasks", [{"id": inside["id"], "listId": None}, *body])
    assert status == 200


def test_update_within_full_list_is_allowed(call: Callable, mock_table: Table) -> None:
    full = create_item(call, "POST /lists", {"name": "Full", "order": 0})
    tasks = [
        create_item(call, "POST /tasks", {"title": f"T{index}", "listId": full["id"], "order": 0})
        for index in range(TASKS_PER_LIST)
    ]

    version = get_meta_version(mock_table)
    body = [{"id": tasks[0]["id"], "listId": full["id"], "stage": "done"}]

    assert call("PATCH /tasks", body)[0] == 200
    assert get_meta_version(mock_table) == version


def test_delete_cascades(call: Callable) -> None:
    first_task = create_item(call, "POST /tasks", {"title": "A", "order": 0})
    second_task = create_item(call, "POST /tasks", {"title": "B", "order": 0})
    first_step = create_item(call, "POST /steps", {"title": "S", "taskId": first_task["id"], "order": 0})
    second_step = create_item(call, "POST /steps", {"title": "S", "taskId": second_task["id"], "order": 0})
    other = create_item(call, "POST /tasks", {"title": "Other", "order": 0})
    step = create_item(call, "POST /steps", {"title": "S2", "taskId": other["id"], "order": 0})

    assert call("DELETE /tasks", {"ids": [first_task["id"], second_task["id"]]}) == (
        200,
        build_changes(tasks=[first_task["id"], second_task["id"]], steps=[first_step["id"], second_step["id"]]),
    )
    assert call("GET /data")[1] == {"lists": [], "tasks": [other], "steps": [step]}
    assert call("DELETE /tasks", {"ids": [first_task["id"]]}) == (200, build_changes())


def test_delete_skips_missing_ids(call: Callable) -> None:
    first_task = create_item(call, "POST /tasks", {"title": "A", "order": 0})
    step = create_item(call, "POST /steps", {"title": "S", "taskId": first_task["id"], "order": 0})

    assert call("DELETE /tasks", {"ids": [first_task["id"], "missing"]}) == (
        200,
        build_changes(tasks=[first_task["id"]], steps=[step["id"]]),
    )
    assert call("GET /data")[1] == {"lists": [], "tasks": [], "steps": []}


def test_update_returns_written_values_not_later_writes(
    call: Callable, mock_table: Table, monkeypatch: pytest.MonkeyPatch
) -> None:
    task = create_item(call, "POST /tasks", {"title": "T", "order": 0})
    real = mock_table.meta.client.transact_write_items

    def update_concurrently(TransactItems: list) -> object:
        mock_table.update_item(
            Key={"PK": "user-1", "SK": f"TASK#{task['id']}"},
            UpdateExpression="SET stage = :s",
            ExpressionAttributeValues={":s": "waiting"},
        )
        return real(TransactItems=TransactItems)

    monkeypatch.setattr(mock_table.meta.client, "transact_write_items", update_concurrently)

    status, updated = call("PATCH /tasks", [{"id": task["id"], "due": "2030-01-02"}])

    assert (status, updated) == (200, build_changes(tasks=[{**task, "due": "2030-01-02"}]))
    assert call("GET /data")[1]["tasks"][0]["stage"] == "waiting"


def test_update_task_deleted_after_read_is_404(call: Callable, mock_table: Table, race: Callable) -> None:
    first_task = create_item(call, "POST /tasks", {"title": "A", "order": 0})
    second_task = create_item(call, "POST /tasks", {"title": "B", "order": 0})
    race(lambda: call("DELETE /tasks", {"ids": [second_task["id"]]}))
    before = mock_table.scan()["Items"]

    body = [{"id": first_task["id"], "title": "A2"}, {"id": second_task["id"], "title": "B2"}]
    assert call("PATCH /tasks", body) == (404, {"error": "Task not found"})
    assert mock_table.scan()["Items"] == before


def test_move_out_during_list_delete_keeps_task(call: Callable, race: Callable) -> None:
    task_list = create_item(call, "POST /lists", {"name": "L", "order": 0})
    task = create_item(call, "POST /tasks", {"title": "T", "listId": task_list["id"], "order": 0})
    race(lambda: call("PATCH /tasks", [{"id": task["id"], "listId": None}]))

    assert call("DELETE /lists", {"ids": [task_list["id"]]}) == (200, build_changes(lists=[task_list["id"]]))
    assert call("GET /data")[1]["tasks"] == [{**task, "listId": None}]


def test_create_in_list_deleted_after_read_is_404(call: Callable, race: Callable) -> None:
    task_list = create_item(call, "POST /lists", {"name": "L", "order": 0})
    race(lambda: call("DELETE /lists", {"ids": [task_list["id"]]}))

    assert call("POST /tasks", {"title": "T", "listId": task_list["id"], "order": 0}) == (
        404,
        {"error": "List not found"},
    )
    assert call("GET /data")[1] == {"lists": [], "tasks": [], "steps": []}


def test_move_to_list_deleted_after_read_is_404(call: Callable, race: Callable) -> None:
    task_list = create_item(call, "POST /lists", {"name": "L", "order": 0})
    task = create_item(call, "POST /tasks", {"title": "T", "order": 0})
    race(lambda: call("DELETE /lists", {"ids": [task_list["id"]]}))

    assert call("PATCH /tasks", [{"id": task["id"], "listId": task_list["id"]}]) == (
        404,
        {"error": "List not found"},
    )
    assert call("GET /data")[1] == {"lists": [], "tasks": [task], "steps": []}


def test_move_into_list_filled_after_read_is_409(call: Callable, race: Callable) -> None:
    task_list = create_item(call, "POST /lists", {"name": "L", "order": 0})
    fill_list(call, task_list["id"], TASKS_PER_LIST - 1)
    task = create_item(call, "POST /tasks", {"title": "T", "order": 0})
    race(lambda: call("POST /tasks", {"title": "concurrent", "listId": task_list["id"], "order": 0}))

    assert call("PATCH /tasks", [{"id": task["id"], "listId": task_list["id"]}]) == (409, {"error": "List is full"})

    tasks = call("GET /data")[1]["tasks"]
    assert next(stored_task for stored_task in tasks if stored_task["id"] == task["id"])["listId"] is None
    assert len([stored_task for stored_task in tasks if stored_task["listId"] == task_list["id"]]) == TASKS_PER_LIST


def test_create_over_list_limit_after_stale_read_is_409(call: Callable, race: Callable) -> None:
    task_list = create_item(call, "POST /lists", {"name": "L", "order": 0})
    fill_list(call, task_list["id"], TASKS_PER_LIST - 1)
    race(lambda: call("POST /tasks", {"title": "concurrent", "listId": task_list["id"], "order": 0}))

    assert call("POST /tasks", {"title": "too many", "listId": task_list["id"], "order": 0})[0] == 409

    tasks = call("GET /data")[1]["tasks"]
    assert len([task for task in tasks if task["listId"] == task_list["id"]]) == TASKS_PER_LIST


def test_delete_with_step_added_after_read_removes_step(call: Callable, mock_table: Table, race: Callable) -> None:
    task = create_item(call, "POST /tasks", {"title": "T", "order": 0})
    race(lambda: call("POST /steps", {"title": "S", "taskId": task["id"], "order": 0}))

    assert call("DELETE /tasks", {"ids": [task["id"]]})[0] == 200
    assert [
        item["SK"]
        for item in mock_table.scan()["Items"]
        if isinstance(item["SK"], str) and item["SK"].startswith(("TASK#", "STEP#"))
    ] == []


def test_update_clears_due(call: Callable, mock_table: Table) -> None:
    task = create_item(call, "POST /tasks", {"title": "T", "due": "2026-12-01", "order": 0})

    assert call("PATCH /tasks", [{"id": task["id"], "due": None}]) == (
        200,
        build_changes(tasks=[{**task, "due": None}]),
    )
    assert mock_table.get_item(Key={"PK": "user-1", "SK": f"TASK#{task['id']}"})["Item"]["due"] is None


def test_max_batch_fits_transaction(call: Callable) -> None:
    lists = [
        create_item(call, "POST /lists", {"name": f"L{index}", "order": 0})
        for index in range(BATCH_MAX // TASKS_PER_LIST + 1)
    ]
    tasks = [create_item(call, "POST /tasks", {"title": f"T{index}", "order": 0}) for index in range(BATCH_MAX)]

    body = [{"id": task["id"], "listId": lists[index // TASKS_PER_LIST]["id"]} for index, task in enumerate(tasks)]
    assert call("PATCH /tasks", body)[0] == 200

    assert call("DELETE /tasks", {"ids": [task["id"] for task in tasks]}) == (
        200,
        build_changes(tasks=[task["id"] for task in tasks]),
    )
    assert call("GET /data")[1]["tasks"] == []
