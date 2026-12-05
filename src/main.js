import "@fontsource-variable/inter";
import "bootstrap/dist/css/bootstrap.min.css";
import "bootstrap-icons/font/bootstrap-icons.css";
import "bootstrap";
import "./styles/index.css";
import { getSessionAccount } from "./core/auth.js";
import { bootstrapApp } from "./ui/app.js";
import { mountAuthScreen } from "./ui/AuthScreen.js";

if (getSessionAccount()) {
  bootstrapApp();
} else {
  mountAuthScreen();
}
