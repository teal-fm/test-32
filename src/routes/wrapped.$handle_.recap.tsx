import { createFileRoute, redirect } from "@tanstack/react-router";

// Old links: stories + recap now lives at /wrapped/$handle.
export const Route = createFileRoute("/wrapped/$handle_/recap")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/wrapped/$handle", params: { handle: params.handle }, replace: true });
  },
});
