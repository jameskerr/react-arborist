import { dragAndDrop } from "../support/drag.js";

describe("Shared DndContext Demo", () => {
  beforeEach(() => {
    cy.visitHydrated("http://localhost:3000/shared-dnd-context");
  });

  it("reorders two trees with overlapping node IDs independently", () => {
    dragAndDrop(
      cy.get("[data-testid=backlog-panel] [role=treeitem]").contains("Audit keyboard focus"),
      cy.get("[data-testid=backlog-panel] [role=treeitem]").contains("Triage bug reports"),
      { yRatio: 0.9 },
    );

    cy.get("[data-testid=backlog-panel] [role=treeitem]").should(($items) => {
      const names = [...$items].map((el) => el.textContent);
      expect(names[0]).to.contain("Publish release notes");
      expect(names[1]).to.contain("Triage bug reports");
      expect(names[2]).to.contain("Audit keyboard focus");
    });

    // Sprint keeps its original order even though both trees use IDs "1", "2", "3".
    cy.get("[data-testid=sprint-panel] [role=treeitem]").should(($items) => {
      const names = [...$items].map((el) => el.textContent);
      expect(names[0]).to.contain("External DndContext support");
      expect(names[1]).to.contain("Docs polish");
      expect(names[2]).to.contain("Release candidate QA");
    });

    dragAndDrop(
      cy.get("[data-testid=sprint-panel] [role=treeitem]").contains("Release candidate QA"),
      cy.get("[data-testid=sprint-panel] [role=treeitem]").contains("External DndContext support"),
      { yRatio: 0.2 },
    );

    cy.get("[data-testid=sprint-panel] [role=treeitem]").should(($items) => {
      const names = [...$items].map((el) => el.textContent);
      expect(names[0]).to.contain("Release candidate QA");
      expect(names[1]).to.contain("External DndContext support");
      expect(names[2]).to.contain("Docs polish");
    });
  });

  it("drops a tree item onto an external droppable zone", () => {
    dragAndDrop(
      cy.get("[data-testid=backlog-panel] [role=treeitem]").contains("Publish release notes"),
      cy.get("[data-testid=archive-zone]"),
      { yRatio: 0.5 },
    );

    cy.get("[data-testid=archive-list]").should(
      "contain.text",
      "Publish release notes (Backlog #2)",
    );
    cy.get("[data-testid=backlog-panel] [role=treeitem]").should("have.length", 2);
    cy.get("[data-testid=sprint-panel] [role=treeitem]").should("have.length", 3);
  });
});
