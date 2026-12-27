"use client";

import { Toaster } from "react-hot-toast";

export { toast } from "react-hot-toast";

export function ToastProvider() {
  return (
    <Toaster
      position="bottom-center"
      gutter={10}
      toastOptions={{
        duration: 3200,
        style: {
          background: "var(--color-surface)",
          color: "var(--color-ink)",
          border: "1px solid var(--color-line)",
          borderRadius: "12px",
          boxShadow: "var(--shadow-brand-card)",
          fontFamily: "var(--font-sans)",
          fontSize: "14px",
          fontWeight: 600,
          padding: "10px 14px",
        },
        success: {
          iconTheme: {
            primary: "var(--color-success)",
            secondary: "var(--color-surface)",
          },
        },
        error: {
          iconTheme: {
            primary: "var(--color-danger)",
            secondary: "var(--color-surface)",
          },
        },
      }}
    />
  );
}
