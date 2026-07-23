import { expect, test } from "@playwright/test";

const technicianDashboard = {
  summary: {
    decisions_total: 4,
    twins_total: 1,
    incidents_open: 1,
    normal: 0,
    degraded: 0,
    warning: 1,
    critical: 0,
  },
  sources: [],
  contracts: [],
  profiles: [],
  policies: [],
  twins: [],
  events: [],
  incidents: [],
  decisions: [],
};

test("un visiteur peut envoyer une demande au support", async ({ page }) => {
  await page.route("**/api/support/contact", async (route) => {
    await route.fulfill({ status: 201, contentType: "application/json", body: "{}" });
  });

  await page.goto("/login");
  await page.getByRole("button", { name: "Contacter le support" }).click();
  const dialog = page.getByRole("dialog", { name: "Contacter le support" });
  await dialog.getByLabel("Nom complet").fill("Mohamed Moutaoikil");
  await dialog.getByLabel("E-mail").fill("mohamed@example.test");
  await dialog.getByLabel("Message").fill("Le capteur de la ruche ne remonte plus de message.");
  await dialog.getByRole("button", { name: "Envoyer le message" }).click();

  await expect(page.getByText("Message envoyé !")).toBeVisible();
});

test("un technicien accede au pipeline operationnel", async ({ page }) => {
  await page.route("**/auth/login", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        access_token: "header.eyJ1c2VyX2lkIjoxLCJyb2xlIjoidGVjaG5pY2lhbiIsInN1YiI6InRlY2huaWNpZW5AaWJlZS50ZXN0In0.signature",
        role: "technician",
        email: "technicien@ibee.test",
        user_id: 1,
        apiculteur_id: null,
        is_pending: false,
      }),
    });
  });
  await page.route("**/api/technician/operational/dashboard", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(technicianDashboard),
    });
  });

  await page.goto("/technician-login");
  await page.getByLabel("E-mail").fill("technicien@ibee.test");
  await page.getByLabel("Mot de passe").fill("mot-de-passe-test");
  await page.getByRole("button", { name: "Accéder au cockpit" }).click();

  await expect(page.getByRole("heading", { name: "Pipeline IoT" })).toBeVisible();
  await page.getByRole("button", { name: "Centre de décisions" }).click();
  await expect(page.getByRole("heading", { name: "Centre de decisions" })).toBeVisible();
});
