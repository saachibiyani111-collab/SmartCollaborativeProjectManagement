/**
 * Users, sessions and password-reset tokens.
 * (Replaces repository/UserRepository.java — MySQL is now the only store, no in-memory cache.)
 */
import { Db, db } from '../config/db';
import type { SessionUser } from '../types';

const USER_COLUMNS = `u.user_id AS id, u.username, u.full_name AS fullName, u.email, u.job_title AS jobTitle, u.bio,
  u.avatar_color AS avatarColor, u.is_available AS isAvailable, u.is_platform_admin AS isPlatformAdmin,
  u.weekly_capacity_hours AS weeklyCapacityHours`;

function toUser(row: any): SessionUser {
  return { ...row, isAvailable: Boolean(row.isAvailable), isPlatformAdmin: Boolean(row.isPlatformAdmin) };
}

export interface UserAuthRow extends SessionUser {
  passwordHash: string;
  isActive: boolean;
}

export const userRepo = {
  async findById(id: number, conn: Db = db): Promise<SessionUser | null> {
    const row = await conn.one(`SELECT ${USER_COLUMNS} FROM users u WHERE u.user_id = ?`, [id]);
    return row ? toUser(row) : null;
  },

  /** Login lookup by e-mail or (legacy) username. */
  async findForLogin(identifier: string, conn: Db = db): Promise<UserAuthRow | null> {
    const row = await conn.one(
      `SELECT ${USER_COLUMNS}, u.password_hash AS passwordHash, u.is_active AS isActive
       FROM users u WHERE u.email = ? OR u.username = ? ORDER BY (u.email = ?) DESC LIMIT 1`,
      [identifier.toLowerCase(), identifier, identifier.toLowerCase()],
    );
    return row ? { ...toUser(row), passwordHash: row.passwordHash, isActive: Boolean(row.isActive) } : null;
  },

  async findAuthById(id: number, conn: Db = db): Promise<UserAuthRow | null> {
    const row = await conn.one(
      `SELECT ${USER_COLUMNS}, u.password_hash AS passwordHash, u.is_active AS isActive FROM users u WHERE u.user_id = ?`,
      [id],
    );
    return row ? { ...toUser(row), passwordHash: row.passwordHash, isActive: Boolean(row.isActive) } : null;
  },

  async findByEmail(email: string, conn: Db = db): Promise<SessionUser | null> {
    const row = await conn.one(`SELECT ${USER_COLUMNS} FROM users u WHERE u.email = ?`, [email.toLowerCase()]);
    return row ? toUser(row) : null;
  },

  async usernameExists(username: string, conn: Db = db): Promise<boolean> {
    return (await conn.one('SELECT 1 AS x FROM users WHERE username = ?', [username])) !== null;
  },

  async create(
    input: { username: string; passwordHash: string; fullName: string; email: string; role?: string; avatarColor?: string; isPlatformAdmin?: boolean },
    conn: Db = db,
  ): Promise<number> {
    const result = await conn.execute(
      `INSERT INTO users (username, password_hash, full_name, email, role, avatar_color, is_platform_admin)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        input.username,
        input.passwordHash,
        input.fullName,
        input.email.toLowerCase(),
        input.role ?? 'TEAM_MEMBER',
        input.avatarColor ?? null,
        input.isPlatformAdmin ?? false,
      ],
    );
    return result.insertId;
  },

  async countAll(conn: Db = db): Promise<number> {
    const row = await conn.one<{ n: number }>('SELECT COUNT(*) AS n FROM users');
    return row?.n ?? 0;
  },

  async updateProfile(
    id: number,
    patch: Partial<{ fullName: string; jobTitle: string | null; bio: string | null; avatarColor: string | null; isAvailable: boolean; weeklyCapacityHours: number }>,
    conn: Db = db,
  ): Promise<void> {
    const map: Record<string, string> = {
      fullName: 'full_name',
      jobTitle: 'job_title',
      bio: 'bio',
      avatarColor: 'avatar_color',
      isAvailable: 'is_available',
      weeklyCapacityHours: 'weekly_capacity_hours',
    };
    const sets: string[] = [];
    const params: unknown[] = [];
    for (const [key, column] of Object.entries(map)) {
      const value = (patch as Record<string, unknown>)[key];
      if (value !== undefined) {
        sets.push(`${column} = ?`);
        params.push(value);
      }
    }
    if (sets.length === 0) return;
    params.push(id);
    await conn.execute(`UPDATE users SET ${sets.join(', ')} WHERE user_id = ?`, params);
  },

  async setPassword(id: number, passwordHash: string, conn: Db = db): Promise<void> {
    await conn.execute('UPDATE users SET password_hash = ? WHERE user_id = ?', [passwordHash, id]);
  },

  async setAvailability(id: number, available: boolean, conn: Db = db): Promise<void> {
    await conn.execute('UPDATE users SET is_available = ? WHERE user_id = ?', [available, id]);
  },

  async setActive(id: number, active: boolean, conn: Db = db): Promise<void> {
    await conn.execute('UPDATE users SET is_active = ? WHERE user_id = ?', [active, id]);
  },

  async touchLastSeen(id: number, conn: Db = db): Promise<void> {
    await conn.execute('UPDATE users SET last_seen_at = UTC_TIMESTAMP() WHERE user_id = ?', [id]);
  },

  // ---------------------------------------------------------------- sessions
  async createSession(input: { userId: number; tokenHash: string; userAgent: string | null; ip: string | null; expiresAt: Date }, conn: Db = db): Promise<number> {
    const result = await conn.execute(
      'INSERT INTO sessions (user_id, token_hash, user_agent, ip_address, expires_at, last_used_at) VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP())',
      [input.userId, input.tokenHash, input.userAgent?.slice(0, 255) ?? null, input.ip?.slice(0, 64) ?? null, input.expiresAt],
    );
    return result.insertId;
  },

  /** Returns the session owner when the token is valid, not revoked, not expired and the account is active. */
  async findSession(tokenHash: string, conn: Db = db): Promise<{ sessionId: number; user: SessionUser } | null> {
    const row = await conn.one(
      `SELECT s.session_id AS sessionId, ${USER_COLUMNS}
       FROM sessions s JOIN users u ON u.user_id = s.user_id
       WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > UTC_TIMESTAMP() AND u.is_active = TRUE`,
      [tokenHash],
    );
    if (!row) return null;
    const { sessionId, ...user } = row;
    return { sessionId, user: toUser(user) };
  },

  async touchSession(sessionId: number, conn: Db = db): Promise<void> {
    await conn.execute('UPDATE sessions SET last_used_at = UTC_TIMESTAMP() WHERE session_id = ?', [sessionId]);
  },

  async revokeSession(sessionId: number, conn: Db = db): Promise<void> {
    await conn.execute('UPDATE sessions SET revoked_at = UTC_TIMESTAMP() WHERE session_id = ? AND revoked_at IS NULL', [sessionId]);
  },

  async revokeAllSessions(userId: number, exceptSessionId: number | null = null, conn: Db = db): Promise<void> {
    await conn.execute(
      'UPDATE sessions SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND revoked_at IS NULL AND session_id <> ?',
      [userId, exceptSessionId ?? 0],
    );
  },

  // ---------------------------------------------------------------- password reset
  async createResetToken(userId: number, tokenHash: string, expiresAt: Date, conn: Db = db): Promise<void> {
    await conn.execute('UPDATE password_reset_tokens SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL', [userId]);
    await conn.execute('INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)', [userId, tokenHash, expiresAt]);
  },

  async findValidResetToken(tokenHash: string, conn: Db = db): Promise<{ resetId: number; userId: number } | null> {
    return conn.one(
      `SELECT reset_id AS resetId, user_id AS userId FROM password_reset_tokens
       WHERE token_hash = ? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP()`,
      [tokenHash],
    );
  },

  async markResetTokenUsed(resetId: number, conn: Db = db): Promise<void> {
    await conn.execute('UPDATE password_reset_tokens SET used_at = UTC_TIMESTAMP() WHERE reset_id = ?', [resetId]);
  },
};
