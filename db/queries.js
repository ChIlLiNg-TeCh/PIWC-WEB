import { sql } from "drizzle-orm";

function bindParameters(statement, values) {
  const parts = statement.split("?");
  if (parts.length !== values.length + 1)
    throw new Error("Incorrect SQL parameter count");
  const fragments = [sql.raw(parts[0])];
  for (const [index, value] of values.entries())
    fragments.push(sql`${value}`, sql.raw(parts[index + 1]));
  return sql.join(fragments);
}

export function createQueries(database) {
  const execute = (statement, values = []) =>
    database.execute(bindParameters(statement, values));
  const all = async (statement, values) =>
    (await execute(statement, values)).rows;
  const get = async (statement, values) => (await all(statement, values))[0];
  const run = async (statement, values) => {
    const result = await execute(statement, values);
    return {
      id: result.rows[0]?.id,
      changes: result.rowCount ?? result.affectedRows,
    };
  };
  const transaction = (operation) =>
    database.transaction((connection) => operation(createQueries(connection)));
  return { run, get, all, transaction };
}
