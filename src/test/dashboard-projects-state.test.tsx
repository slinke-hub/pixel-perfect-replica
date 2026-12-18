import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DashboardProjectsState } from "@/features/events/DashboardProjectsState";

describe("dashboard projects query states", () => {
  it("shows a schema-specific message and retries without implying the list is empty", () => {
    const onRetry = vi.fn();
    render(
      <DashboardProjectsState
        kind="error"
        error={{
          code: "PGRST205",
          message: "Could not find the table 'public.event_projects' in the schema cache",
        }}
        language="en"
        onRetry={onRetry}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("projects service is not ready");
    expect(screen.queryByText("A new celebration awaits")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("shows a separate generic load error", () => {
    render(
      <DashboardProjectsState
        kind="error"
        error={new Error("Network request failed")}
        language="en"
        onRetry={() => undefined}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Check your connection");
    expect(screen.queryByText("A new celebration awaits")).not.toBeInTheDocument();
  });

  it("renders a successful empty result as empty without an error or retry action", () => {
    render(<DashboardProjectsState kind="empty" language="en" />);

    expect(screen.getByText("A new celebration awaits")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });

  it("renders loading separately from empty and error", () => {
    render(<DashboardProjectsState kind="loading" language="en" />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading your designs");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
