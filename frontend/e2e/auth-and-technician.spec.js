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

test("un technicien accède à son espace terrain", async ({ page }) => {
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
  await page.route("**/api/technician/interventions", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ items: [] }),
    });
  });

  await page.goto("/technician-login");
  await page.getByLabel("E-mail").fill("technicien@ibee.test");
  await page.getByLabel("Mot de passe").fill("mot-de-passe-test");
  await page.getByRole("button", { name: "Accéder à mon espace" }).click();

  await expect(page.getByRole("heading", { name: "Tableau de bord" })).toBeVisible();
  await page.getByLabel("Navigation technicien")
    .getByRole("button", { name: "Centre d'interventions" }).click();
  await expect(page.getByRole("heading", { name: "Centre d'interventions" })).toBeVisible();
});

test("un superviseur évalue un scénario opérationnel isolé", async ({ page }) => {
  await page.route("**/auth/login", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        access_token: "header.eyJ1c2VyX2lkIjoxLCJyb2xlIjoic3VwZXJ2aXNvciIsInN1YiI6InN1cGVydmlzZXVyQGliZWUudGVzdCJ9.signature",
        role: "supervisor",
        email: "superviseur@ibee.test",
        user_id: 1,
        apiculteur_id: null,
        is_pending: false,
      }),
    });
  });
  await page.route("**/api/supervisor/operational/dashboard", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ...technicianDashboard,
        twins: [{ id: 1, hive_id: 7, hive_name: "Ruche 7", device_id: "70b3d57ed0064a12", global_severity: "NORMAL", signals: [], events: [] }],
      }),
    });
  });
  await page.route("**/api/simulations", async (route) => {
    await route.fulfill({
      status: 202,
      contentType: "application/json",
      body: JSON.stringify({
        simulationId: "sim-001",
        correlationId: "corr-001",
        status: "ACCEPTED",
        submittedAt: "2026-07-28T10:00:00Z",
        decision: { globalSeverity: "CRITICAL", primaryReasons: ["NO_POWER"] },
      }),
    });
  });

  await page.goto("/technician-login");
  await page.getByLabel("E-mail").fill("superviseur@ibee.test");
  await page.getByLabel("Mot de passe").fill("mot-de-passe-test");
  await page.getByRole("button", { name: "Accéder à mon espace" }).click();
  await page.getByRole("button", { name: "Simulation" }).click();
  await page.getByRole("button", { name: "Lancer une simulation" }).click();
  await page.getByRole("button", { name: "Continuer" }).click();
  await page.getByRole("button", { name: "Continuer" }).click();
  await page.getByRole("button", { name: "Continuer" }).click();
  await page.getByRole("button", { name: "Lancer la simulation" }).click();

  await expect(page.getByRole("dialog", { name: "Résultat de la simulation" })).toContainText("CRITICAL");
});

test("un superviseur évalue un scénario biologique isolé", async ({ page }) => {
  await page.route("**/auth/login", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        access_token: "header.eyJ1c2VyX2lkIjoxLCJyb2xlIjoic3VwZXJ2aXNvciIsInN1YiI6InN1cGVydmlzZXVyQGliZWUudGVzdCJ9.signature",
        role: "supervisor",
        email: "superviseur@ibee.test",
        user_id: 1,
        apiculteur_id: null,
        is_pending: false,
      }),
    });
  });
  await page.route("**/api/supervisor/operational/dashboard", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ...technicianDashboard,
        twins: [{ id: 1, hive_id: 7, hive_name: "Ruche 7", device_id: "70b3d57ed0064a12", global_severity: "NORMAL", signals: [], events: [] }],
      }),
    });
  });
  await page.route("**/api/simulations", async (route) => {
    const request = route.request().postDataJSON();
    expect(request.simulationType).toBe("BIOLOGICAL");
    expect(request.states).toEqual({});
    await route.fulfill({
      status: 202,
      contentType: "application/json",
      body: JSON.stringify({
        simulationId: "bio-001",
        correlationId: request.event.correlationId,
        status: "ACCEPTED",
        decision: { globalSeverity: "WARNING", primaryReasons: ["TEMPERATURE_OUTSIDE_NORMAL_RANGE"] },
      }),
    });
  });

  await page.goto("/technician-login");
  await page.getByLabel("E-mail").fill("superviseur@ibee.test");
  await page.getByLabel("Mot de passe").fill("mot-de-passe-test");
  await page.getByRole("button", { name: "Accéder à mon espace" }).click();
  await page.getByRole("button", { name: "Simulation" }).click();
  await page.getByRole("button", { name: "Lancer une simulation" }).click();
  await page.getByRole("button", { name: "Continuer" }).click();
  await page.getByRole("button", { name: "Continuer" }).click();
  await page.getByRole("button", { name: "Continuer" }).click();
  await page.getByRole("button", { name: "Lancer la simulation" }).click();

  await expect(page.getByRole("dialog", { name: "Résultat de la simulation" })).toContainText("WARNING");
});
