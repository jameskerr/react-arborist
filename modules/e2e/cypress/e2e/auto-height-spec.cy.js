/* The /auto-height demo renders four trees, all with 24px rows:

     [data-cy=fill]        100 flat items, height="100%" in a 240px parent
     [data-cy=auto]        8 open nodes, height="auto"          -> 192px
     [data-cy=capped]      the same 8 nodes, maxHeight={120}    -> 120px
     [data-cy=css-capped]  the same 8 nodes, maxHeight="100%" in a 120px parent

   and five edge cases, under "Edge cases":

     [data-cy=flex]        100 items, height="100%" below a 40px header in a 240px flex column
     [data-cy=fractional]  100 items, height="100%" in a 240.5px parent
     [data-cy=fit-content] 8 open nodes, height="fit-content"
     [data-cy=hidden-tab]  100 items, height="100%" in a 200px box, mounted display: none
     [data-cy=vh]          100 items, height="25vh"
*/

const ROW_HEIGHT = 24;
const OPEN_NODES = 8;

describe("Auto Height Demo", () => {
  beforeEach(() => {
    cy.visit("http://localhost:3000/auto-height");
  });

  it("fills a parent given a percentage height", () => {
    cy.get("[data-cy=fill] [role=tree]").should("have.css", "height", "240px");
  });

  it("renders only the rows that fit the parent", () => {
    /* 240px of 24px rows is ten, plus react-window's overscan — not all 100. */
    cy.get("[data-cy=fill] [role=treeitem]").should("have.length.lessThan", 20);
    cy.get("[data-cy=fill] [role=treeitem]").should("have.length.greaterThan", 5);
  });

  it("follows the parent as it resizes", () => {
    cy.get("[data-cy=fill] [role=treeitem]").then(($rows) => {
      const before = $rows.length;
      cy.get("[data-cy=resize-parent]").click();
      cy.get("[data-cy=fill] [role=tree]").should("have.css", "height", "480px");
      cy.get("[data-cy=fill] [role=treeitem]").should("have.length.greaterThan", before);
    });
  });

  it("grows to fit its rows with height auto", () => {
    cy.get("[data-cy=auto] [role=tree]").should(
      "have.css",
      "height",
      `${OPEN_NODES * ROW_HEIGHT}px`,
    );
    cy.get("[data-cy=auto] [role=treeitem]").should("have.length", OPEN_NODES);
  });

  it("shrinks when a folder closes", () => {
    cy.get("[data-cy=auto] [role=treeitem]").contains("Documents").click();

    /* Two leaves gone: six rows left. */
    cy.get("[data-cy=auto] [role=tree]").should("have.css", "height", `${6 * ROW_HEIGHT}px`);
    cy.get("[data-cy=auto] [role=treeitem]").should("have.length", 6);
  });

  it("stops growing at a numeric maxHeight", () => {
    cy.get("[data-cy=capped] [role=tree]").should("have.css", "height", "120px");
    /* Capped at five rows' worth, so the list is still virtualized. */
    cy.get("[data-cy=capped] [role=treeitem]").should("have.length.lessThan", OPEN_NODES);
  });

  it("measures a CSS maxHeight against the parent", () => {
    cy.get("[data-cy=css-capped] [role=tree]").should("have.css", "height", "120px");
    cy.get("[data-cy=css-capped] [role=treeitem]").should("have.length.lessThan", OPEN_NODES);
  });

  describe("edge cases", () => {
    it("fills what a flex column leaves it", () => {
      cy.get("[data-cy=flex] [role=tree]").should("have.css", "height", "200px");
      cy.get("[data-cy=flex] [role=treeitem]").should("have.length.greaterThan", 5);
    });

    it("rounds a fractional height down, so the list never overflows the tree", () => {
      cy.get("[data-cy=fractional] [role=treeitem]").should("have.length.greaterThan", 5);
      cy.get("[data-cy=fractional] [role=tree]").should(($tree) => {
        const tree = $tree[0].getBoundingClientRect().height;
        const list = $tree[0].firstElementChild.getBoundingClientRect().height;
        expect(tree).to.equal(240.5);
        expect(list).to.equal(240);
      });
    });

    it("treats fit-content like auto", () => {
      cy.get("[data-cy=fit-content] [role=tree]").should(
        "have.css",
        "height",
        `${OPEN_NODES * ROW_HEIGHT}px`,
      );
      cy.get("[data-cy=fit-content] [role=treeitem]").should("have.length", OPEN_NODES);
    });

    it("renders rows once a hidden tab is shown, without warning", () => {
      cy.window().then((win) => cy.spy(win.console, "warn").as("warn"));
      cy.get("[data-cy=tab-second]").click();
      cy.get("[data-cy=hidden-tab] [role=tree]").should("have.css", "height", "200px");
      cy.get("[data-cy=hidden-tab] [role=treeitem]").should("have.length.greaterThan", 5);
      cy.get("@warn").should("not.have.been.called");
    });

    it("follows the viewport with a vh height", () => {
      cy.viewport(1000, 800);
      cy.get("[data-cy=vh] [role=tree]").should("have.css", "height", "200px");
      cy.viewport(1000, 400);
      cy.get("[data-cy=vh] [role=tree]").should("have.css", "height", "100px");
      cy.get("[data-cy=vh] [role=treeitem]").should("have.length.lessThan", 10);
    });
  });
});
