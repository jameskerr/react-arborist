// ***********************************************
// This example commands.js shows you how to
// create various custom commands and overwrite
// existing commands.
//
// For more comprehensive examples of custom
// commands please read more here:
// https://on.cypress.io/custom-commands
// ***********************************************
//
//
// -- This is a parent command --
// Cypress.Commands.add('login', (email, password) => { ... })
//
//
// -- This is a child command --
// Cypress.Commands.add('drag', { prevSubject: 'element'}, (subject, options) => { ... })
//
//
// -- This is a dual command --
// Cypress.Commands.add('dismiss', { prevSubject: 'optional'}, (subject, options) => { ... })
//
//
// -- This will overwrite an existing command --
// Cypress.Commands.overwrite('visit', (originalFn, url, options) => { ... })

// The showcase is a static export, so rows are on the page before React has
// hydrated and attached any handlers; drags fired in that window do nothing.
Cypress.Commands.add("visitHydrated", (url) => {
  cy.visit(url);
  cy.get("html[data-hydrated]");
});

// react-dnd applies a dragover on the next animation frame, so a drop fired in
// the same frame reads the pointer position from dragstart instead.
Cypress.Commands.add("nextFrame", () =>
  cy
    .window()
    .then((win) => new Cypress.Promise((resolve) => win.requestAnimationFrame(() => resolve()))),
);
