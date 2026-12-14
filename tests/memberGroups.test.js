import test from "node:test";
import assert from "node:assert/strict";
import { getMemberAgeGroup } from "../memberGroups.js";

const today = new Date("2026-12-13T12:00:00Z");

test("classifies age boundaries into church groups and ministries", () => {
  const cases = [
    ["2013-12-14", "children", "Children's Ministry"],
    ["2013-12-13", "teens", "Youth Ministry"],
    ["2006-12-14", "teens", "Youth Ministry"],
    ["2006-12-13", "young-adults", "Youth Ministry"],
    ["1990-12-14", "young-adults", "Youth Ministry"],
    ["1990-12-13", "adult-members", "Adult Members"],
  ];

  for (const [dateOfBirth, key, ministry] of cases) {
    const grouping = getMemberAgeGroup(dateOfBirth, today);
    assert.equal(grouping.age_group_key, key);
    assert.equal(grouping.ministry_group, ministry);
  }

  assert.equal(getMemberAgeGroup("2026-12-13", today).age, 0);
});

test("keeps the age group until the birthday and rejects invalid dates", () => {
  assert.equal(getMemberAgeGroup("2013-12-14", today).age, 12);
  assert.equal(getMemberAgeGroup("2027-01-01", today), null);
  assert.equal(getMemberAgeGroup("2026-02-30", today), null);
  assert.equal(getMemberAgeGroup("", today), null);
});
