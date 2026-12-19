import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./index.css";

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-zinc-50 text-zinc-900">
          <div className="max-w-md w-full bg-white border border-zinc-200 rounded-xl p-6 shadow-sm space-y-3">
            <h1 className="text-base font-semibold text-rose-600">Something went wrong</h1>
            <p className="text-xs text-zinc-600 font-mono break-words">
              {this.state.error?.message || "Unexpected rendering error."}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
