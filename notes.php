<?php
// ============================================================
//  FocusFlow v2 — Notes API
//  File: api/notes.php
//  Endpoints:
//    GET    /api/notes.php?task_id=N  → list notes for task
//    POST   /api/notes.php            → add note
//    DELETE /api/notes.php?id=N       → delete note
// ============================================================

require_once __DIR__ . '/config.php';
$uid    = requireAuth();
$method = $_SERVER['REQUEST_METHOD'];
$db     = getDB();

if ($method === 'GET') {
    $taskId = (int)($_GET['task_id'] ?? 0);
    if (!$taskId) { fail('task_id required'); exit(); }

    // Verify task belongs to user
    $check = $db->prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?');
    $check->execute([$taskId, $uid]);
    if (!$check->fetch()) { fail('Task not found', 404); exit(); }

    $stmt = $db->prepare('SELECT * FROM notes WHERE task_id = ? ORDER BY created_at DESC');
    $stmt->execute([$taskId]);
    ok($stmt->fetchAll());
    exit();
}

if ($method === 'POST') {
    $d       = input();
    $taskId  = (int)($d['task_id'] ?? 0);
    $content = trim($d['content'] ?? '');

    if (!$taskId || !$content) { fail('task_id and content required'); exit(); }

    // Verify task ownership
    $check = $db->prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?');
    $check->execute([$taskId, $uid]);
    if (!$check->fetch()) { fail('Task not found', 404); exit(); }

    $stmt = $db->prepare('INSERT INTO notes (task_id, user_id, content) VALUES (?,?,?)');
    $stmt->execute([$taskId, $uid, $content]);
    $id = $db->lastInsertId();

    $s = $db->prepare('SELECT * FROM notes WHERE id = ?');
    $s->execute([$id]);
    ok($s->fetch());
    exit();
}

if ($method === 'DELETE') {
    $id   = (int)($_GET['id'] ?? 0);
    $stmt = $db->prepare('DELETE FROM notes WHERE id = ? AND user_id = ?');
    $stmt->execute([$id, $uid]);
    ok(['deleted' => $id]);
    exit();
}

fail('Bad request', 400);
