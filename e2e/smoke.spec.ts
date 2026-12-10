import { expect, test } from "@playwright/test";

// Demo data (see src/domain/demo.ts): income 3 x ₹85,000, allocations 3 x ₹68,500 => ₹49,500 Unassigned.
test("try demo, pay a bill from the pop-up, allocate salary, add an expense", async ({ page }) => {
  await page.goto("/signin");
  await page.getByRole("button", { name: "Try demo" }).click();
  await expect(page.getByTestId("demo-banner")).toContainText("Demo account");

  // The reminder pop-up lists the bill that is always due within its window.
  const popup = page.getByRole("dialog", { name: "Bills due" });
  await expect(popup).toBeVisible();
  await expect(popup).toContainText("Electricity");
  await popup.locator("li", { hasText: "Electricity" }).getByRole("button", { name: "Mark paid" }).click();
  await expect(popup).not.toContainText("Electricity");
  if (await popup.isVisible()) await popup.getByRole("button", { name: "Close" }).click();

  await page.goto("/allocate");
  await expect(page.getByText("Unassigned: ₹49,500.00")).toBeVisible();
  const income = page.locator("form", { has: page.getByRole("button", { name: "Add income" }) });
  await income.getByPlaceholder("Amount ₹").fill("10000");
  await income.getByRole("button", { name: "Add income" }).click();
  await expect(page.getByText("Unassigned: ₹59,500.00")).toBeVisible();

  const split = page.locator("form", { has: page.getByRole("button", { name: "Allocate" }) });
  await split.getByLabel("Groceries").fill("10000");
  await split.getByRole("button", { name: "Allocate" }).click();
  await expect(page.getByText("Unassigned: ₹49,500.00")).toBeVisible();

  await page.goto("/expenses");
  const expense = page.locator("form", { has: page.getByRole("button", { name: "Add expense" }) });
  await expense.getByPlaceholder("Amount ₹").fill("500");
  await expense.getByPlaceholder("Note").fill("smoke test");
  await expense.getByRole("button", { name: "Add expense" }).click();
  await expect(page.locator(`input[value="smoke test"]`)).toBeVisible();
});
