<?php
// ============================================================
//  FocusFlow v2 — Auth API
//  File: api/auth.php
//  Endpoints:
//    POST /api/auth.php?action=register
//    POST /api/auth.php?action=login
//    POST /api/auth.php?action=logout
//    GET  /api/auth.php?action=me
// ============================================================

require_once __DIR__ . '/config.php';
startSession();

$action = $_GET['action'] ?? '';

switch ($action) {

    // ── Register ──────────────────────────────────────────────
    case 'register':
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') { fail('POST required'); break; }
        $d = input();
        $username = trim($d['username'] ?? '');
        $email    = trim($d['email']    ?? '');
        $password = $d['password']      ?? '';
        $avatar   = $d['avatar']        ?? '🎓';

        if (strlen($username) < 3) { fail('Username must be at least 3 characters'); break; }
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) { fail('Invalid email address'); break; }
        if (strlen($password) < 6) { fail('Password must be at least 6 characters'); break; }

        $db   = getDB();
        $hash = password_hash($password, PASSWORD_BCRYPT);

        try {
            $stmt = $db->prepare('INSERT INTO users (username, email, password, avatar) VALUES (?,?,?,?)');
            $stmt->execute([$username, $email, $hash, $avatar]);
            $uid = (int)$db->lastInsertId();
            $_SESSION['user_id']  = $uid;
            $_SESSION['username'] = $username;
            ok(['id' => $uid, 'username' => $username, 'email' => $email, 'avatar' => $avatar]);
        } catch (PDOException $e) {
            if (str_contains($e->getMessage(), 'Duplicate')) {
                fail('Username or email already exists');
            } else {
                fail('Registration failed: ' . $e->getMessage());
            }
        }
        break;

    // ── Login ─────────────────────────────────────────────────
    case 'login':
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') { fail('POST required'); break; }
        $d        = input();
        $username = trim($d['username'] ?? '');
        $password = $d['password']      ?? '';

        if (!$username || !$password) { fail('Username and password required'); break; }

        $db   = getDB();
        $stmt = $db->prepare('SELECT * FROM users WHERE username = ? OR email = ? LIMIT 1');
        $stmt->execute([$username, $username]);
        $user = $stmt->fetch();

        if (!$user || !password_verify($password, $user['password'])) {
            fail('Invalid credentials', 401);
            break;
        }

        $_SESSION['user_id']  = $user['id'];
        $_SESSION['username'] = $user['username'];
        ok([
            'id'        => $user['id'],
            'username'  => $user['username'],
            'email'     => $user['email'],
            'avatar'    => $user['avatar'],
            'dark_mode' => (bool)$user['dark_mode'],
        ]);
        break;

    // ── Logout ────────────────────────────────────────────────
    case 'logout':
        session_destroy();
        ok(['message' => 'Logged out']);
        break;

    // ── Me (check session) ────────────────────────────────────
    case 'me':
        $uid = getCurrentUserId();
        if (!$uid) { fail('Not logged in', 401); break; }

        $db   = getDB();
        $stmt = $db->prepare('SELECT id, username, email, avatar, dark_mode FROM users WHERE id = ?');
        $stmt->execute([$uid]);
        $user = $stmt->fetch();

        if (!$user) { fail('User not found', 404); break; }
        ok($user);
        break;

    // ── Update preferences ────────────────────────────────────
    case 'preferences':
        $uid = requireAuth();
        $d   = input();
        $db  = getDB();
        if (isset($d['dark_mode'])) {
            $stmt = $db->prepare('UPDATE users SET dark_mode = ? WHERE id = ?');
            $stmt->execute([(int)(bool)$d['dark_mode'], $uid]);
        }
        ok(['updated' => true]);
        break;

    default:
        fail('Unknown action', 404);
}
