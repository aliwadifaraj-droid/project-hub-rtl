import { db, rowsToObjects } from "./db";

let _tableReady: Promise<void> | null = null;

function ensureTable(): Promise<void> {
  if (_tableReady) return _tableReady;
  _tableReady = db
    .execute(
      `CREATE TABLE IF NOT EXISTS visits (
         id          TEXT PRIMARY KEY,
         project_id  TEXT,
         visited_at  TEXT NOT NULL DEFAULT (datetime('now'))
       )`,
    )
    .then(() =>
      Promise.all([
        db
          .execute(
            `CREATE INDEX IF NOT EXISTS idx_visits_project ON visits(project_id)`,
          )
          .catch(() => undefined),
        db
          .execute(
            `CREATE INDEX IF NOT EXISTS idx_visits_visited_at ON visits(visited_at)`,
          )
          .catch(() => undefined),
      ]),
    )
    .then(() => undefined)
    .catch(() => undefined);
  return _tableReady;
}

export async function insertVisit(projectId: string): Promise<void> {
  await ensureTable();
  const id = crypto.randomUUID();
  await db.execute(
    `INSERT INTO visits (id, project_id, visited_at) VALUES (?, ?, ?)`,
    [id, projectId, new Date().toISOString()],
  );
}

export async function getVisitStats(): Promise<{
  today: number;
  week: number;
  month: number;
  total: number;
  daily: { date: string; count: number }[];
}> {
  await ensureTable();

  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  const startOfWeek = new Date(now);
  startOfWeek.setDate(now.getDate() - 6);
  startOfWeek.setHours(0, 0, 0, 0);

  const startOfMonth = new Date(now);
  startOfMonth.setDate(now.getDate() - 29);
  startOfMonth.setHours(0, 0, 0, 0);

  const todayCount = rowsToObjects<{ c: number }>(
    await db.execute(
      `SELECT COUNT(*) AS c FROM visits WHERE datetime(visited_at) >= datetime(?)`,
      [startOfToday.toISOString()],
    ),
  )[0]?.c ?? 0;

  const weekCount = rowsToObjects<{ c: number }>(
    await db.execute(
      `SELECT COUNT(*) AS c FROM visits WHERE datetime(visited_at) >= datetime(?)`,
      [startOfWeek.toISOString()],
    ),
  )[0]?.c ?? 0;

  const monthCount = rowsToObjects<{ c: number }>(
    await db.execute(
      `SELECT COUNT(*) AS c FROM visits WHERE datetime(visited_at) >= datetime(?)`,
      [startOfMonth.toISOString()],
    ),
  )[0]?.c ?? 0;

  const totalCount = rowsToObjects<{ c: number }>(
    await db.execute(`SELECT COUNT(*) AS c FROM visits`),
  )[0]?.c ?? 0;

  const dailyRows = rowsToObjects<{ d: string; c: number }>(
    await db.execute(
      `SELECT date(visited_at) AS d, COUNT(*) AS c
       FROM visits
       WHERE datetime(visited_at) >= datetime(?)
       GROUP BY date(visited_at)
       ORDER BY d ASC`,
      [startOfMonth.toISOString()],
    ),
  );

  const dailyMap = new Map(dailyRows.map((r) => [r.d, Number(r.c)]));
  const daily: { date: string; count: number }[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    d.setHours(0, 0, 0, 0);
    const key = d.toISOString().slice(0, 10);
    daily.push({ date: key, count: dailyMap.get(key) ?? 0 });
  }

  return {
    today: Number(todayCount),
    week: Number(weekCount),
    month: Number(monthCount),
    total: Number(totalCount),
    daily,
  };
}
