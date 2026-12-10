import postgres from "postgres";

export type DatabaseQuery = <Row extends Record<string, unknown>>(statement: string, params?: (string | number)[]) => Promise<Row[]>;

let connection: ReturnType<typeof postgres> | undefined;

export const databaseQuery: DatabaseQuery = async <Row extends Record<string, unknown>>(statement: string, params: (string | number)[] = []) => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not configured");
  connection ??= postgres(url, { max: 3, prepare: false, idle_timeout: 20, connect_timeout: 4 });
  return await connection.unsafe<Row[]>(statement, params);
};
