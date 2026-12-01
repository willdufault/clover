from datetime import date

import api
import db
import recurrence
import schema


def check_user_limit(items: list, kind: str) -> None:
    if sum(db.kind_of(i) == kind for i in items) >= schema.USER_LIMITS[kind]:
        raise api.ApiError(409, f"{kind.capitalize()} limit reached")


def check_parent(items: list, parent_kind: str, parent_id: str, child_field: str, limit: int) -> None:
    db.by_id(items, parent_kind, [parent_id])
    if sum(i.get(child_field) == parent_id for i in items) >= limit:
        raise api.ApiError(409, f"{parent_kind.capitalize()} is full")


def resolve_repeat(task: dict, data: dict) -> dict:
    if "due" in data and data["due"] is None and "repeat" not in data:
        data = {**data, "repeat": None}
    if "repeat" in data and data["repeat"] is None:
        return {**data, "repeatDay": None, "repeatEndOfMonth": None}

    merged = {**task, **data}
    if not merged.get("repeat"):
        return data
    if merged["due"] is None:
        raise api.ApiError(400, "Repeat requires a due date")
    if "due" in data or "repeat" in data:
        data = {**data, **recurrence.repeat_fields(date.fromisoformat(merged["due"]))}
    return data


def completes_occurrence(task: dict, data: dict) -> bool:
    return data.get("stage") == "done" and bool({**task, **data}.get("repeat"))


def next_occurrence(task: dict, data: dict, today: date) -> dict:
    merged = {**task, **data}
    due = recurrence.next_due(
        date.fromisoformat(merged["due"]),
        today,
        merged["repeat"],
        int(merged["repeatDay"]),
        merged["repeatEndOfMonth"],
    )
    return {**data, "due": due.isoformat(), "stage": "open"}


def changes(**groups: list) -> dict:
    return {"lists": [], "tasks": [], "steps": [], **groups}


def ids_of(items: list) -> list:
    return [db.id_of(i) for i in items]


def get_data(event: dict, user_id: str) -> dict:
    data = {"lists": [], "tasks": [], "steps": []}
    names = {"LIST": "lists", "TASK": "tasks", "STEP": "steps"}
    for item in db.load_all(user_id):
        if item["SK"] == "META":
            continue
        data[names[db.kind_of(item)]].append(db.to_api(item))
    return api.response(200, data)


def create_list(event: dict, user_id: str) -> dict:
    data = schema.validate(schema.LIST_FIELDS, api.parse_body(event))
    items = db.load_all(user_id)
    check_user_limit(items, "LIST")
    return api.response(201, changes(lists=[db.create(user_id, "LIST", data, items)]))


def update_list(event: dict, user_id: str) -> dict:
    patches = schema.parse_patches(event, schema.LIST_FIELDS)
    return api.response(200, changes(lists=db.update_many(user_id, "LIST", patches, db.load_all(user_id))))


def delete_list(event: dict, user_id: str) -> dict:
    ids = schema.parse_ids(event)
    items = db.load_all(user_id)
    lists = db.matching(items, "LIST", ids)
    tasks = db.children(items, "TASK", "listId", ids)
    task_ids = ids_of(tasks)
    steps = db.children(items, "STEP", "taskId", task_ids)
    db.delete_parents(user_id, items, lists, tasks, steps)
    return api.response(200, changes(lists=ids_of(lists), tasks=ids_of(tasks), steps=ids_of(steps)))


def create_task(event: dict, user_id: str) -> dict:
    data = resolve_repeat({}, schema.validate(schema.TASK_FIELDS, api.parse_body(event)))
    items = db.load_all(user_id)
    check_user_limit(items, "TASK")
    if data["listId"] is not None:
        check_parent(items, "LIST", data["listId"], "listId", schema.TASKS_PER_LIST)
    return api.response(201, changes(tasks=[db.create(user_id, "TASK", data, items)]))


def update_task(event: dict, user_id: str) -> dict:
    patches = schema.parse_patches(event, schema.TASK_FIELDS)
    items = db.load_all(user_id)
    tasks = db.by_id(items, "TASK", [i for i, _ in patches])
    resolved = []
    reset_task_ids = set()
    for task_id, data in patches:
        task = tasks[task_id]
        data = resolve_repeat(task, data)
        if completes_occurrence(task, data):
            data = next_occurrence(task, data, schema.parse_today(event))
            reset_task_ids.add(task_id)
        resolved.append((task_id, data))
    list_of = {db.id_of(i): i["listId"] for i in items if db.kind_of(i) == "TASK"}
    targets = set()
    for task_id, data in resolved:
        list_id = data.get("listId", list_of[task_id])
        if list_id != list_of[task_id]:
            targets.add(list_id)
        list_of[task_id] = list_id
    for list_id in targets - {None}:
        db.by_id(items, "LIST", [list_id])
        if list(list_of.values()).count(list_id) > schema.TASKS_PER_LIST:
            raise api.ApiError(409, "List is full")
    checks = [db.bump(user_id, items)] if targets else []
    updated = db.update_many(user_id, "TASK", resolved, items, checks)
    closed_step_ids = [
        db.id_of(step) for step in db.children(items, "STEP", "taskId", reset_task_ids) if step["stage"] != "open"
    ]
    reopened = db.update_each(user_id, "STEP", closed_step_ids, {"stage": "open"})
    return api.response(200, changes(tasks=updated, steps=reopened))


def delete_task(event: dict, user_id: str) -> dict:
    ids = schema.parse_ids(event)
    items = db.load_all(user_id)
    tasks = db.matching(items, "TASK", ids)
    steps = db.children(items, "STEP", "taskId", ids)
    db.delete_parents(user_id, items, tasks, steps)
    return api.response(200, changes(tasks=ids_of(tasks), steps=ids_of(steps)))


def create_step(event: dict, user_id: str) -> dict:
    data = schema.validate(schema.STEP_FIELDS, api.parse_body(event))
    items = db.load_all(user_id)
    check_user_limit(items, "STEP")
    check_parent(items, "TASK", data["taskId"], "taskId", schema.STEPS_PER_TASK)
    return api.response(201, changes(steps=[db.create(user_id, "STEP", data, items)]))


def update_step(event: dict, user_id: str) -> dict:
    patches = schema.parse_patches(event, schema.STEP_EDITABLE)
    return api.response(200, changes(steps=db.update_many(user_id, "STEP", patches, db.load_all(user_id))))


def delete_step(event: dict, user_id: str) -> dict:
    ids = schema.parse_ids(event)
    items = db.load_all(user_id)
    steps = db.matching(items, "STEP", ids) + db.orphan_steps(items)
    db.delete(steps)
    return api.response(200, changes(steps=ids_of(steps)))
