export const memberAgeGroups = [
  {
    key: "children",
    label: "Children",
    ageRange: "0-12",
    ministry: "Children's Ministry",
    minAge: 0,
    maxAge: 12,
  },
  {
    key: "teens",
    label: "Teens",
    ageRange: "13-19",
    ministry: "Youth Ministry",
    minAge: 13,
    maxAge: 19,
  },
  {
    key: "young-adults",
    label: "Young Adults",
    ageRange: "20-35",
    ministry: "Youth Ministry",
    minAge: 20,
    maxAge: 35,
  },
  {
    key: "adult-members",
    label: "Adult Members",
    ageRange: "36+",
    ministry: "Adult Members",
    minAge: 36,
    maxAge: Infinity,
  },
];

export function getMemberAgeGroup(dateOfBirth, today = new Date()) {
  if (
    typeof dateOfBirth !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)
  )
    return null;

  const [year, month, day] = dateOfBirth.split("-").map(Number);
  const birthDate = new Date(0);
  birthDate.setUTCHours(0, 0, 0, 0);
  birthDate.setUTCFullYear(year, month - 1, day);
  if (
    birthDate.getUTCFullYear() !== year ||
    birthDate.getUTCMonth() !== month - 1 ||
    birthDate.getUTCDate() !== day
  )
    return null;

  let age = today.getUTCFullYear() - year;
  if (
    today.getUTCMonth() < month - 1 ||
    (today.getUTCMonth() === month - 1 && today.getUTCDate() < day)
  )
    age -= 1;
  if (age < 0) return null;

  const group = memberAgeGroups.find(
    ({ minAge, maxAge }) => age >= minAge && age <= maxAge,
  );
  if (!group) return null;

  return {
    age,
    age_group: group.label,
    age_group_key: group.key,
    ministry_group: group.ministry,
  };
}
