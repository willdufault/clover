from datetime import date

import api
import db
import recurrence
import schema


def check_user_limit(items: list, kind: str) -> None:
    if sum(db.get_kind(i) == kind for i in items) >= schema.USER_LIMITS[kind]:
        raise api.ApiError(409, f"{kind.capitalize()} limit reached")


def check_parent_capacity(items: list, parent_kind: str, parent_id: str, parent_field: str, limit: int) -> None:
    db.get_by_ids(items, parent_kind, [parent_id])
    if sum(i.get(parent_field) == parent_id for i in items) >= limit:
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
        data = {**data, **recurrence.derive_repeat_fields(date.fromisoformat(merged["due"]))}
    return data


def is_completing_occurrence(task: dict, data: dict) -> bool:
    return data.get("stage") == "done" and bool({**task, **data}.get("repeat"))


def advance_occurrence(task: dict, data: dict, today: date) -> dict:
    merged = {**task, **data}
    due = recurrence.compute_next_due(
        date.fromisoformat(merged["due"]),
        today,
        merged["repeat"],
        int(merged["repeatDay"]),
        merged["repeatEndOfMonth"],
    )

    return {**data, "due": due.isoformat(), "stage": "open"}


def build_changes(**groups: list) -> dict:
    return {"lists": [], "tasks": [], "steps": [], **groups}


def get_ids(items: list) -> list:
    return [db.get_id(i) for i in items]


def get_data(event: dict, user_id: str) -> dict:
    data = {"lists": [], "tasks": [], "steps": []}
    names = {"LIST": "lists", "TASK": "tasks", "STEP": "steps"}

    for item in db.load_user_items(user_id):
        if item["SK"] == "META":
            continue
        data[names[db.get_kind(item)]].append(db.serialize_item(item))

    return api.build_response(200, data)


def create_list(event: dict, user_id: str) -> dict:
    data = schema.validate(schema.LIST_FIELDS, api.parse_body(event))

    items = db.load_user_items(user_id)
    check_user_limit(items, "LIST")

    return api.build_response(201, build_changes(lists=[db.create(user_id, "LIST", data, items)]))


def update_list(event: dict, user_id: str) -> dict:
    patches = schema.parse_patches(event, schema.LIST_FIELDS)
    return api.build_response(
        200, build_changes(lists=db.update_atomic(user_id, "LIST", patches, db.load_user_items(user_id)))
    )


def delete_list(event: dict, user_id: str) -> dict:
    ids = schema.parse_ids(event)

    items = db.load_user_items(user_id)
    lists = db.filter_by_ids(items, "LIST", ids)
    tasks = db.filter_children(items, "TASK", "listId", ids)
    task_ids = get_ids(tasks)
    steps = db.filter_children(items, "STEP", "taskId", task_ids)

    db.delete_parents(user_id, items, lists, tasks, steps)
    return api.build_response(200, build_changes(lists=get_ids(lists), tasks=get_ids(tasks), steps=get_ids(steps)))


def create_task(event: dict, user_id: str) -> dict:
    data = resolve_repeat({}, schema.validate(schema.TASK_FIELDS, api.parse_body(event)))

    items = db.load_user_items(user_id)
    check_user_limit(items, "TASK")
    if data["listId"] is not None:
        check_parent_capacity(items, "LIST", data["listId"], "listId", schema.TASKS_PER_LIST)

    return api.build_response(201, build_changes(tasks=[db.create(user_id, "TASK", data, items)]))


def update_task(event: dict, user_id: str) -> dict:
    patches = schema.parse_patches(event, schema.TASK_FIELDS)

    items = db.load_user_items(user_id)
    tasks = db.get_by_ids(items, "TASK", [i for i, _ in patches])

    resolved = []
    reset_task_ids = set()
    for task_id, data in patches:
        task = tasks[task_id]
        data = resolve_repeat(task, data)
        if is_completing_occurrence(task, data):
            data = advance_occurrence(task, data, schema.parse_today(event))
            reset_task_ids.add(task_id)
        resolved.append((task_id, data))

    list_id_by_task = {db.get_id(i): i["listId"] for i in items if db.get_kind(i) == "TASK"}
    target_list_ids = set()
    for task_id, data in resolved:
        list_id = data.get("listId", list_id_by_task[task_id])
        if list_id != list_id_by_task[task_id]:
            target_list_ids.add(list_id)
        list_id_by_task[task_id] = list_id

    for list_id in target_list_ids - {None}:
        db.get_by_ids(items, "LIST", [list_id])
        if list(list_id_by_task.values()).count(list_id) > schema.TASKS_PER_LIST:
            raise api.ApiError(409, "List is full")

    extra_writes = [db.build_bump(user_id, items)] if target_list_ids else []
    updated = db.update_atomic(user_id, "TASK", resolved, items, extra_writes)

    closed_steps = [
        step for step in db.filter_children(items, "STEP", "taskId", reset_task_ids) if step["stage"] != "open"
    ]
    reopened = db.update_existing(user_id, "STEP", get_ids(closed_steps), {"stage": "open"})

    return api.build_response(200, build_changes(tasks=updated, steps=reopened))


def delete_task(event: dict, user_id: str) -> dict:
    ids = schema.parse_ids(event)

    items = db.load_user_items(user_id)
    tasks = db.filter_by_ids(items, "TASK", ids)
    steps = db.filter_children(items, "STEP", "taskId", ids)

    db.delete_parents(user_id, items, tasks, steps)
    return api.build_response(200, build_changes(tasks=get_ids(tasks), steps=get_ids(steps)))


def create_step(event: dict, user_id: str) -> dict:
    data = schema.validate(schema.STEP_FIELDS, api.parse_body(event))

    items = db.load_user_items(user_id)
    check_user_limit(items, "STEP")
    check_parent_capacity(items, "TASK", data["taskId"], "taskId", schema.STEPS_PER_TASK)

    return api.build_response(201, build_changes(steps=[db.create(user_id, "STEP", data, items)]))


def update_step(event: dict, user_id: str) -> dict:
    patches = schema.parse_patches(event, schema.STEP_EDITABLE_FIELDS)
    return api.build_response(
        200, build_changes(steps=db.update_atomic(user_id, "STEP", patches, db.load_user_items(user_id)))
    )


def delete_step(event: dict, user_id: str) -> dict:
    ids = schema.parse_ids(event)

    items = db.load_user_items(user_id)
    steps = db.filter_by_ids(items, "STEP", ids) + db.find_orphan_steps(items)

    db.delete(steps)
    return api.build_response(200, build_changes(steps=get_ids(steps)))
