import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { SectionShell } from "@/components/property-investor-analysis/section-shell";

describe("SectionShell — collapsed/expanded initial state", () => {
  it("starts collapsed when isExpanded is false, with the content region hidden", () => {
    render(
      <SectionShell id="test-section" title="Test Section" isExpanded={false} onToggle={vi.fn()}>
        <p>Body content</p>
      </SectionShell>,
    );

    expect(screen.getByRole("button", { name: "Test Section" })).toHaveAttribute("aria-expanded", "false");
    const content = screen.getByText("Body content").closest("div")!;
    expect(content).not.toBeVisible();
  });

  it("starts expanded when isExpanded is true, with the content region visible", () => {
    render(
      <SectionShell id="test-section" title="Test Section" isExpanded={true} onToggle={vi.fn()}>
        <p>Body content</p>
      </SectionShell>,
    );

    expect(screen.getByRole("button", { name: "Test Section" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Body content")).toBeVisible();
  });
});

describe("SectionShell — disclosure button", () => {
  it("calls onToggle when the button is clicked", () => {
    const onToggle = vi.fn();
    render(
      <SectionShell id="test-section" title="Test Section" isExpanded={false} onToggle={onToggle}>
        <p>Body content</p>
      </SectionShell>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Test Section" }));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("aria-expanded reflects the caller-controlled isExpanded prop, not internal state", () => {
    const { rerender } = render(
      <SectionShell id="test-section" title="Test Section" isExpanded={false} onToggle={vi.fn()}>
        <p>Body content</p>
      </SectionShell>,
    );
    expect(screen.getByRole("button", { name: "Test Section" })).toHaveAttribute("aria-expanded", "false");

    rerender(
      <SectionShell id="test-section" title="Test Section" isExpanded={true} onToggle={vi.fn()}>
        <p>Body content</p>
      </SectionShell>,
    );
    expect(screen.getByRole("button", { name: "Test Section" })).toHaveAttribute("aria-expanded", "true");
  });

  it("is a real, keyboard-operable native <button>, not a simulated div", () => {
    render(
      <SectionShell id="test-section" title="Test Section" isExpanded={false} onToggle={vi.fn()}>
        <p>Body content</p>
      </SectionShell>,
    );
    const button = screen.getByRole("button", { name: "Test Section" });
    expect(button.tagName).toBe("BUTTON");
  });
});

describe("SectionShell — aria-controls / region association", () => {
  it("aria-controls on the button points to the id of the actual content region", () => {
    render(
      <SectionShell id="test-section" title="Test Section" isExpanded={true} onToggle={vi.fn()}>
        <p>Body content</p>
      </SectionShell>,
    );

    const button = screen.getByRole("button", { name: "Test Section" });
    const controlledId = button.getAttribute("aria-controls");
    expect(controlledId).toBeTruthy();
    const content = screen.getByText("Body content").closest(`#${controlledId}`);
    expect(content).not.toBeNull();
  });

  it("the content region is labelled by the section heading", () => {
    render(
      <SectionShell id="test-section" title="Test Section" isExpanded={true} onToggle={vi.fn()}>
        <p>Body content</p>
      </SectionShell>,
    );

    const heading = screen.getByRole("heading", { level: 2, name: "Test Section" });
    const content = screen.getByText("Body content").closest("div")!;
    expect(content.getAttribute("aria-labelledby")).toBe(heading.id);
  });
});

describe("SectionShell — hidden content is genuinely inert", () => {
  it("collapsed content is not visible and is not reachable by getByText's default visibility-aware queries", () => {
    render(
      <SectionShell id="test-section" title="Test Section" isExpanded={false} onToggle={vi.fn()}>
        <button type="button">Nested action</button>
      </SectionShell>,
    );

    // The element still exists in the DOM (aria-controls can legitimately reference it)...
    const nestedButton = screen.getByRole("button", { name: "Nested action", hidden: true });
    expect(nestedButton).toBeInTheDocument();
    // ...but is not visible, and native `hidden` removes it from the accessible/default query tree.
    expect(nestedButton).not.toBeVisible();
    expect(screen.queryByRole("button", { name: "Nested action" })).not.toBeInTheDocument();
  });
});

describe("SectionShell — heading focusability", () => {
  it("the h2 heading has tabIndex={-1}, so it's programmatically focusable but not in the normal Tab order", () => {
    render(
      <SectionShell id="test-section" title="Test Section" isExpanded={true} onToggle={vi.fn()}>
        <p>Body content</p>
      </SectionShell>,
    );

    const heading = screen.getByRole("heading", { level: 2, name: "Test Section" });
    expect(heading).toHaveAttribute("tabindex", "-1");
    heading.focus();
    expect(document.activeElement).toBe(heading);
  });

  it("exposes its heading element via the headingRef callback for the owning shell to capture", () => {
    let captured: HTMLHeadingElement | null = null;
    render(
      <SectionShell
        id="test-section"
        title="Test Section"
        isExpanded={true}
        onToggle={vi.fn()}
        headingRef={(node) => {
          captured = node;
        }}
      >
        <p>Body content</p>
      </SectionShell>,
    );

    expect(captured).not.toBeNull();
    expect(captured).toBe(screen.getByRole("heading", { level: 2, name: "Test Section" }));
  });
});
