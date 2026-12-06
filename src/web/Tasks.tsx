import { useEffect, useState, type FormEvent } from "react";
import type { Task } from "../server/db";

// The tasks widget. It loads its own data, and every change to the list comes from what the
// server returned, so two quick actions can't overwrite each other.
export function Tasks() {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [text, setText] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Tasks with a toggle in flight. Their checkbox is disabled, so the next toggle starts from what the server returned.
  const [toggling, setToggling] = useState<ReadonlySet<number>>(new Set());

  useEffect(() => {
    request<{ tasks: Task[] }>("/api/tasks")
      .then((body) => setTasks(body.tasks))
      .catch((e: Error) => setError(`Couldn't load tasks: ${e.message}`));
  }, []);

  async function add(event: FormEvent) {
    event.preventDefault();
    setAdding(true);
    try {
      const created = await request<Task>("/api/tasks", { method: "POST", body: JSON.stringify({ text }) });
      setTasks((prev) => [...(prev ?? []), created]);
      setText("");
      setError(null);
    } catch (e) {
      setError(`Couldn't add the task: ${(e as Error).message}`);
    } finally {
      setAdding(false);
    }
  }

  async function toggle(task: Task) {
    setToggling((prev) => new Set(prev).add(task.id));
    try {
      const updated = await request<Task>(`/api/tasks/${task.id}`, {
        method: "PATCH",
        body: JSON.stringify({ done: !task.done }),
      });
      setTasks((prev) => (prev ?? []).map((t) => (t.id === updated.id ? updated : t)));
      setError(null);
    } catch (e) {
      setError(`Couldn't update the task: ${(e as Error).message}`);
    } finally {
      setToggling((prev) => {
        const next = new Set(prev);
        next.delete(task.id);
        return next;
      });
    }
  }

  return (
    <section aria-labelledby="tasks-heading">
      <h2 id="tasks-heading">Tasks</h2>
      <form onSubmit={add} style={{ display: "flex", gap: "0.5rem" }}>
        <input
          aria-label="New task"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Add a task"
          style={{ flex: 1, minWidth: 0 }}
        />
        <button type="submit" disabled={adding}>
          Add
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {tasks === null ? (
        !error && <p>Loading…</p>
      ) : tasks.length === 0 ? (
        <p>No tasks yet.</p>
      ) : (
        <ul style={{ listStyle: "none", padding: 0 }}>
          {tasks.map((task) => (
            <li key={task.id}>
              <label style={{ textDecoration: task.done ? "line-through" : undefined }}>
                <input
                  type="checkbox"
                  checked={task.done}
                  disabled={toggling.has(task.id)}
                  onChange={() => toggle(task)}
                /> {task.text}
              </label>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// A JSON request that throws with the server's error message, or the HTTP status, when it fails.
async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
  return body as T;
}
