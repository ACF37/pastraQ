import { createRoot } from "react-dom/client";
import MainPage from "../app/page";
import UraPage from "../app/bbs/ura/page";
import OutPage from "../app/out/page";
import "../app/globals.css";

function AppRouter() {
  const pathname = window.location.pathname.replace(/\/+$/, "") || "/";

  if (pathname === "/out") return <OutPage />;
  if (pathname === "/bbs/ura") return <UraPage />;
  return <MainPage />;
}

const root = document.getElementById("root");
if (!root) throw new Error("#root が見つかりません");

createRoot(root).render(<AppRouter />);
