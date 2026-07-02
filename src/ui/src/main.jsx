import { render } from 'preact';
import './skeleton.css';

// Пустой каркас-экран (M22.2): подтверждает, что сборка Vite + Preact работает.
// Роутер/состояние/разделы появятся в M22.4–M22.6; design-CSS Cloud UI подключается в M26.
function App() {
  return (
    <main class="skeleton-screen">
      <h1>hh-auto-otkliki — панель управления</h1>
      <p class="skeleton-note">Каркас Cloud UI загружен. Разделы появятся в следующих задачах.</p>
    </main>
  );
}

render(<App />, document.getElementById('app'));
