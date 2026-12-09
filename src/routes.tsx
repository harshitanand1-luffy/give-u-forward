import { createBrowserRouter, Navigate } from "react-router"
import Home from "./pages/Home"
import Dashboard from "./pages/Dashboard"
import LoginPage from "./pages/LoginPage"

export const router = createBrowserRouter([
  { path: "/", Component: Home },
  { path: "/login/:role", Component: LoginPage },
  { path: "/dashboard", Component: Dashboard },
  { path: "*", element: <Navigate to="/" replace /> },
])
