from collections.abc import Callable

import pytest
from mypy_boto3_dynamodb.service_resource import Table

from handlers import build_changes
from schema import STEPS_PER_TASK, TITLE_MAX, USER_LIMITS
from tests.helpers import create_item


@pytest.fixture
def task(call: Callable) -> dict:
    return create_item(call, "POST /tasks", {"title": "T", "order": 0})


def test_create(call: Callable, task: dict) -> None:
    status, body = call("POST /steps", {"title": "S", "taskId": task["id"], "order": 0})
    step = body["steps"][0]
    assert status == 201
    assert step == {"id": step["id"], "taskId": task["id"], "title": "S", "stage": "open", "order": 0}


def test_create_validation(call: Callable, task: dict) -> None:
    assert call("POST /steps", {"title": "S", "order": 0})[0] == 400
    assert call("POST /steps", {"taskId": task["id"], "order": 0})[0] == 400
    assert call("POST /steps", {"title": "x" * (TITLE_MAX + 1), "taskId": task["id"], "order": 0})[0] == 400
    assert call("POST /steps", {"title": "S", "taskId": 5, "order": 0})[0] == 400
    assert call("POST /steps", {"title": "S", "taskId": "missing", "order": 0})[0] == 404
    assert call("POST /steps", {"title": "x" * TITLE_MAX, "taskId": task["id"], "order": 0})[0] == 201


def test_task_limit(call: Callable, task: dict) -> None:
    for index in range(STEPS_PER_TASK):
        assert call("POST /steps", {"title": f"S{index}", "taskId": task["id"], "order": 0})[0] == 201

    assert call("POST /steps", {"title": "x", "taskId": task["id"], "order": 0})[0] == 409


def test_user_limit(call: Callable) -> None:
    for task_index in range(USER_LIMITS["STEP"] // STEPS_PER_TASK):
        status, body = call("POST /tasks", {"title": f"T{task_index}", "order": 0})
        task = body["tasks"][0]
        assert status == 201
        for step_index in range(STEPS_PER_TASK):
            assert call("POST /steps", {"title": f"S{step_index}", "taskId": task["id"], "order": 0})[0] == 201

    task = create_item(call, "POST /tasks", {"title": "last", "order": 0})
    assert call("POST /steps", {"title": "x", "taskId": task["id"], "order": 0})[0] == 409


def test_update(call: Callable, task: dict) -> None:
    step = create_item(call, "POST /steps", {"title": "S", "taskId": task["id"], "order": 0})
    other = create_item(call, "POST /steps", {"title": "O", "taskId": task["id"], "order": 0})
    body = [{"id": step["id"], "stage": "done"}, {"id": other["id"], "title": "O2"}]

    assert call("PATCH /steps", body) == (
        200,
        build_changes(steps=[{**step, "stage": "done"}, {**other, "title": "O2"}]),
    )

    assert call("PATCH /steps", [{"id": step["id"], "taskId": "x"}])[0] == 400
    assert call("PATCH /steps", [{"id": step["id"], "stage": "nope"}])[0] == 400
    assert call("PATCH /steps", [{"id": "missing", "title": "S"}])[0] == 404
    assert call("PATCH /steps", [{"id": step["id"], "title": "x" * (TITLE_MAX + 1)}])[0] == 400


def test_delete(call: Callable, task: dict) -> None:
    first_step = create_item(call, "POST /steps", {"title": "A", "taskId": task["id"], "order": 0})
    second_step = create_item(call, "POST /steps", {"title": "B", "taskId": task["id"], "order": 0})
    third_step = create_item(call, "POST /steps", {"title": "C", "taskId": task["id"], "order": 0})

    assert call("DELETE /steps", {"ids": [first_step["id"], second_step["id"]]}) == (
        200,
        build_changes(steps=[first_step["id"], second_step["id"]]),
    )
    assert call("GET /data")[1]["steps"] == [third_step]
    assert call("DELETE /steps", {"ids": [first_step["id"]]}) == (200, build_changes())


def test_create_on_task_deleted_after_read_is_404(call: Callable, task: dict, race: Callable) -> None:
    race(lambda: call("DELETE /tasks", {"ids": [task["id"]]}))

    assert call("POST /steps", {"title": "S", "taskId": task["id"], "order": 0}) == (
        404,
        {"error": "Task not found"},
    )
    assert call("GET /data")[1] == {"lists": [], "tasks": [], "steps": []}


def test_create_over_task_limit_after_stale_read_is_409(call: Callable, task: dict, race: Callable) -> None:
    for index in range(STEPS_PER_TASK - 1):
        call("POST /steps", {"title": f"S{index}", "taskId": task["id"], "order": 0})

    race(lambda: call("POST /steps", {"title": "concurrent", "taskId": task["id"], "order": 0}))

    assert call("POST /steps", {"title": "too many", "taskId": task["id"], "order": 0}) == (
        409,
        {"error": "Task is full"},
    )
    assert len(call("GET /data")[1]["steps"]) == STEPS_PER_TASK


def test_delete_removes_orphan_steps(call: Callable, task: dict, mock_table: Table) -> None:
    step = create_item(call, "POST /steps", {"title": "S", "taskId": task["id"], "order": 0})
    mock_table.put_item(
        Item={"PK": "user-1", "SK": "STEP#orphan", "taskId": "gone", "title": "O", "stage": "open", "order": 0}
    )

    assert call("DELETE /steps", {"ids": [step["id"]]}) == (200, build_changes(steps=[step["id"], "orphan"]))
    assert call("GET /data")[1] == {"lists": [], "tasks": [task], "steps": []}
