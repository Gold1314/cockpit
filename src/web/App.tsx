import { Calendar } from "./Calendar";
import { Tasks } from "./Tasks";

// The page. Each widget is its own component and loads its own data.
export function App() {
  return (
    <main style={{ fontFamily: "system-ui, sans-serif", maxWidth: 640, margin: "2rem auto", padding: "0 1rem" }}>
      <h1>Cockpit</h1>
      <Calendar />
      <Tasks />
    </main>
  );
}
