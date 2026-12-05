import test from "node:test";
import assert from "node:assert/strict";

// auth.js reads localStorage lazily, so an in-memory implementation is enough
// to exercise the full account lifecycle without a browser.
const memory = new Map();
globalThis.localStorage = {
  getItem(key) {
    return memory.has(key) ? memory.get(key) : null;
  },
  setItem(key, value) {
    memory.set(key, String(value));
  },
  removeItem(key) {
    memory.delete(key);
  },
  clear() {
    memory.clear();
  },
};

const auth = await import("../src/core/auth.js");

const account = {
  displayName: "Nora Quinn",
  username: "noraq",
  email: "nora@example.com",
  password: "sunrise42",
};

test("account lifecycle: register, sign in, update, change password, delete", async (t) => {
  await t.test("registration validates every field", async () => {
    const shortPassword = await auth.registerAccount({ ...account, password: "short" });
    assert.equal(shortPassword.ok, false);
    assert.equal(shortPassword.field, "password");

    const badEmail = await auth.registerAccount({ ...account, email: "not-an-email" });
    assert.equal(badEmail.ok, false);
    assert.equal(badEmail.field, "email");

    const badHandle = await auth.registerAccount({ ...account, username: "!" });
    assert.equal(badHandle.ok, false);
    assert.equal(badHandle.field, "username");
  });

  await t.test("registration creates a session without exposing secrets", async () => {
    const result = await auth.registerAccount(account);
    assert.equal(result.ok, true);
    assert.ok(result.account.id.startsWith("u-"));

    const session = auth.getSessionAccount();
    assert.equal(session.id, result.account.id);
    assert.equal(session.username, "noraq");
    assert.equal(session.demo, false);
    assert.equal("passwordHash" in session, false);
    assert.equal("salt" in session, false);
  });

  await t.test("duplicate usernames and emails are rejected", async () => {
    const duplicateHandle = await auth.registerAccount({
      ...account,
      email: "other@example.com",
    });
    assert.equal(duplicateHandle.ok, false);
    assert.equal(duplicateHandle.field, "username");

    const duplicateEmail = await auth.registerAccount({
      ...account,
      username: "nora-two",
    });
    assert.equal(duplicateEmail.ok, false);
    assert.equal(duplicateEmail.field, "email");
  });

  await t.test("sign-in checks the password and accepts email or username", async () => {
    const wrong = await auth.login({ identifier: "noraq", password: "wrongpass1" });
    assert.equal(wrong.ok, false);
    assert.equal(wrong.field, "password");

    const byUsername = await auth.login({ identifier: "noraq", password: account.password });
    assert.equal(byUsername.ok, true);

    const byEmail = await auth.login({
      identifier: account.email,
      password: account.password,
    });
    assert.equal(byEmail.ok, true);
  });

  await t.test("profile updates persist to the account record", async () => {
    const session = auth.getSessionAccount();
    const result = auth.updateAccount(session.id, {
      displayName: "Nora Q.",
      customStatus: "Building something calm",
      status: "idle",
    });
    assert.equal(result.ok, true);
    assert.equal(result.account.displayName, "Nora Q.");

    const reloaded = auth.getSessionAccount();
    assert.equal(reloaded.displayName, "Nora Q.");
    assert.equal(reloaded.status, "idle");
  });

  await t.test("changing the password invalidates the old one", async () => {
    const session = auth.getSessionAccount();
    const wrongCurrent = await auth.changePassword(session.id, "nottheright1", "newpass99");
    assert.equal(wrongCurrent.ok, false);

    const changed = await auth.changePassword(session.id, account.password, "newpass99");
    assert.equal(changed.ok, true);

    const oldLogin = await auth.login({ identifier: "noraq", password: account.password });
    assert.equal(oldLogin.ok, false);

    const newLogin = await auth.login({ identifier: "noraq", password: "newpass99" });
    assert.equal(newLogin.ok, true);
  });

  await t.test("deleting the account requires the password and clears the session", async () => {
    const session = auth.getSessionAccount();
    const rejected = await auth.deleteAccount(session.id, "wrongpass1");
    assert.equal(rejected.ok, false);

    const deleted = await auth.deleteAccount(session.id, "newpass99");
    assert.equal(deleted.ok, true);
    assert.equal(auth.getSessionAccount(), null);
    assert.equal(auth.hasRegisteredAccounts(), false);
  });
});

test("demo sessions resolve the seeded Aria identity", () => {
  auth.startDemoSession();
  const session = auth.getSessionAccount();
  assert.equal(session.id, "u-aria");
  assert.equal(session.demo, true);
  auth.logout();
  assert.equal(auth.getSessionAccount(), null);
});
