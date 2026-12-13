/* The /lazy-load demo fetches a folder's children, with a one-second delay,
   the first time the folder opens. */

const tree = "[data-cy=lazy-tree]";
const row = (name) => cy.contains(`${tree} [role=treeitem]`, name);

describe("Lazy Load Demo", () => {
  beforeEach(() => {
    cy.visit("http://localhost:3000/lazy-load");
  });

  it("starts with only the top level", () => {
    cy.get(`${tree} [role=treeitem]`).should("have.length", 4);
  });

  it("shows a loading indicator, then the fetched children", () => {
    row("Photos").click();
    row("Photos").find("[data-cy=loading]").should("exist");
    row("beach.jpg").should("exist");
    cy.get(`${tree} [data-cy=loading]`).should("not.exist");
    cy.get(`${tree} [role=treeitem]`).should("have.length", 7);
  });

  it("doesn't fetch again when a loaded folder reopens", () => {
    row("Photos").click();
    row("beach.jpg").should("exist");
    row("Photos").click();
    row("beach.jpg").should("not.exist");
    row("Photos").click();
    row("Photos").find("[data-cy=loading]").should("not.exist");
    row("beach.jpg").should("exist");
  });

  it("loads nested folders", () => {
    row("Projects").click();
    row("arborist").click();
    row("src").click();
    row("tree.tsx").should("exist");
  });

  it("marks a folder that loaded with no children", () => {
    row("Empty Folder").click();
    row("Empty Folder").should("contain", "(empty)");
  });

  it("loads when opened from the keyboard", () => {
    row("todo.txt").click();
    cy.focused().type("{uparrow}{uparrow}{uparrow}{rightarrow}");
    row("Projects").find("[data-cy=loading]").should("exist");
    row("arborist").should("exist");
  });
});
