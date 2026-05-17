<?php
// ============================================================
//  FocusFlow v2 — Tasks API
//  File: api/tasks.php
//  Endpoints:
//    GET    /api/tasks.php               → list tasks (filters via query params)
//    POST   /api/tasks.php               → create task
//    PUT    /api/tasks.php?id=N          → update task
//    DELETE /api/tasks.php?id=N          → delete task
//    POST   /api/tasks.php?action=reorder→ reorder (drag-drop)
//    GET    /api/tasks.php?action=stats  → dashboard stats
// ============================================================

require_once __DIR__ . '/config.php';
$uid    = requireAuth();
$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';
$taskId = isset($_GET['id']) ? (int)$_GET['id'] : 0;
$db     = getDB();

// ── STATS ──────────────────────────────────────────────────
if ($action === 'stats') {
    $stmt = $db->prepare('SELECT category, completed, due_date FROM tasks WHERE user_id = ?');
    $stmt->execute([$uid]);
    $all = $stmt->fetchAll();

    $today = date('Y-m-d');
    $stats = ['total'=>0,'completed'=>0,'pending'=>0,'overdue'=>0,'by_category'=>[]];

    foreach ($all as $t) {
        $stats['total']++;
        if ($t['completed']) $stats['completed']++;
        else {
            $stats['pending']++;
            if ($t['due_date'] && $t['due_date'] < $today) $stats['overdue']++;
        }
        $cat = $t['category'];
        if (!isset($stats['by_category'][$cat])) {
            $stats['by_category'][$cat] = ['total'=>0,'completed'=>0];
        }
        $stats['by_category'][$cat]['total']++;
        if ($t['completed']) $stats['by_category'][$cat]['completed']++;
    }
    ok($stats);
    exit();
}

// ── REORDER ────────────────────────────────────────────────
if ($action === 'reorder' && $method === 'POST') {
    $d     = input();
    $order = $d['order'] ?? []; // array of task ids in new order
    foreach ($order as $pos => $id) {
        $stmt = $db->prepare('UPDATE tasks SET sort_order = ? WHERE id = ? AND user_id = ?');
        $stmt->execute([$pos, (int)$id, $uid]);
    }
    ok(['reordered' => true]);
    exit();
}

// ── STREAK DATA ────────────────────────────────────────────
if ($action === 'streak') {
    // Get last 30 days of activity (completions per day)
    $stmt = $db->prepare(
        "SELECT DATE(logged_at) as day, COUNT(*) as count
         FROM activity_log
         WHERE user_id = ? AND action = 'completed' AND logged_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
         GROUP BY DATE(logged_at)
         ORDER BY day ASC"
    );
    $stmt->execute([$uid]);
    $rows = $stmt->fetchAll();

    // Build a 30-day map
    $map  = [];
    foreach ($rows as $r) $map[$r['day']] = (int)$r['count'];

    $days = [];
    for ($i = 29; $i >= 0; $i--) {
        $d = date('Y-m-d', strtotime("-{$i} days"));
        $days[] = ['date' => $d, 'count' => $map[$d] ?? 0];
    }

    // Calculate current streak
    $streak = 0;
    for ($i = count($days) - 1; $i >= 0; $i--) {
        if ($days[$i]['count'] > 0) $streak++;
        else break;
    }
    ok(['days' => $days, 'streak' => $streak]);
    exit();
}

// ── GET ALL TASKS ──────────────────────────────────────────
if ($method === 'GET' && !$taskId) {
    $where  = ['t.user_id = ?'];
    $params = [$uid];

    if (!empty($_GET['category'])) {
        $where[]  = 't.category = ?';
        $params[] = $_GET['category'];
    }
    if (!empty($_GET['time_frame'])) {
        $where[]  = 't.time_frame = ?';
        $params[] = $_GET['time_frame'];
    }
    if (isset($_GET['completed'])) {
        $where[]  = 't.completed = ?';
        $params[] = (int)(bool)$_GET['completed'];
    }
    if (!empty($_GET['search'])) {
        $where[]  = '(t.name LIKE ? OR t.description LIKE ?)';
        $q        = '%' . $_GET['search'] . '%';
        $params[] = $q;
        $params[] = $q;
    }

    $sql = 'SELECT t.*,
              (SELECT COUNT(*) FROM subtasks s WHERE s.task_id = t.id) as subtask_count,
              (SELECT COUNT(*) FROM subtasks s WHERE s.task_id = t.id AND s.completed = 1) as subtask_done,
              (SELECT COUNT(*) FROM notes n WHERE n.task_id = t.id) as note_count
            FROM tasks t
            WHERE ' . implode(' AND ', $where) . '
            ORDER BY t.completed ASC, t.sort_order ASC, t.priority DESC, t.due_date ASC';

    $stmt = $db->prepare($sql);
    $stmt->execute($params);
    ok($stmt->fetchAll());
    exit();
}

// ── GET SINGLE TASK (with subtasks + notes) ─────────────────
if ($method === 'GET' && $taskId) {
    $stmt = $db->prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?');
    $stmt->execute([$taskId, $uid]);
    $task = $stmt->fetch();
    if (!$task) { fail('Task not found', 404); exit(); }

    // Subtasks
    $s = $db->prepare('SELECT * FROM subtasks WHERE task_id = ? ORDER BY sort_order ASC');
    $s->execute([$taskId]);
    $task['subtasks'] = $s->fetchAll();

    // Notes
    $n = $db->prepare('SELECT * FROM notes WHERE task_id = ? ORDER BY created_at DESC');
    $n->execute([$taskId]);
    $task['notes'] = $n->fetchAll();

    ok($task);
    exit();
}

// ── CREATE TASK ────────────────────────────────────────────
if ($method === 'POST' && !$taskId && !$action) {
    $d = input();
    $name      = trim($d['name']        ?? '');
    $desc      = trim($d['description'] ?? '');
    $category  = $d['category']  ?? '';
    $timeFrame = $d['time_frame'] ?? '';
    $priority  = $d['priority']  ?? 'medium';
    $dueDate   = $d['due_date']  ?? null;
    $subtasks  = $d['subtasks']  ?? [];

    if (!$name)      { fail('Task name required');       exit(); }
    if (!$category)  { fail('Category required');        exit(); }
    if (!$timeFrame) { fail('Time frame required');      exit(); }

    // Get max sort_order for this user
    $max = $db->prepare('SELECT MAX(sort_order) as m FROM tasks WHERE user_id = ?');
    $max->execute([$uid]);
    $sortOrder = ((int)($max->fetch()['m'] ?? 0)) + 1;

    $stmt = $db->prepare(
        'INSERT INTO tasks (user_id, name, description, category, time_frame, priority, due_date, sort_order)
         VALUES (?,?,?,?,?,?,?,?)'
    );
    $stmt->execute([$uid, $name, $desc ?: null, $category, $timeFrame, $priority,
                    $dueDate ?: null, $sortOrder]);
    $taskId = (int)$db->lastInsertId();

    // Insert subtasks if provided
    foreach ($subtasks as $i => $sub) {
        $subName = trim($sub['name'] ?? '');
        if (!$subName) continue;
        $ss = $db->prepare('INSERT INTO subtasks (task_id, name, sort_order) VALUES (?,?,?)');
        $ss->execute([$taskId, $subName, $i]);
    }

    // Log activity
    $log = $db->prepare("INSERT INTO activity_log (user_id, action, task_id) VALUES (?, 'created', ?)");
    $log->execute([$uid, $taskId]);

    // Return new task
    $s = $db->prepare('SELECT * FROM tasks WHERE id = ?');
    $s->execute([$taskId]);
    ok($s->fetch());
    exit();
}

// ── UPDATE TASK ────────────────────────────────────────────
if ($method === 'PUT' && $taskId) {
    $d = input();

    // Check ownership
    $check = $db->prepare('SELECT id, completed FROM tasks WHERE id = ? AND user_id = ?');
    $check->execute([$taskId, $uid]);
    $existing = $check->fetch();
    if (!$existing) { fail('Task not found', 404); exit(); }

    $fields  = [];
    $params  = [];

    $allowed = ['name','description','category','time_frame','priority','due_date','completed','sort_order'];
    foreach ($allowed as $f) {
        if (array_key_exists($f, $d)) {
            $fields[] = "$f = ?";
            $params[] = ($f === 'completed') ? (int)(bool)$d[$f] : ($d[$f] ?: null);
        }
    }

    if ($fields) {
        $params[] = $taskId;
        $params[] = $uid;
        $stmt = $db->prepare('UPDATE tasks SET ' . implode(', ', $fields) . ' WHERE id = ? AND user_id = ?');
        $stmt->execute($params);

        // Log completion
        if (isset($d['completed']) && $d['completed'] && !$existing['completed']) {
            $log = $db->prepare("INSERT INTO activity_log (user_id, action, task_id) VALUES (?, 'completed', ?)");
            $log->execute([$uid, $taskId]);
        }
    }

    // Handle subtask updates
    if (isset($d['subtasks'])) {
        $db->prepare('DELETE FROM subtasks WHERE task_id = ?')->execute([$taskId]);
        foreach ($d['subtasks'] as $i => $sub) {
            $subName = trim($sub['name'] ?? '');
            if (!$subName) continue;
            $ss = $db->prepare('INSERT INTO subtasks (task_id, name, completed, sort_order) VALUES (?,?,?,?)');
            $ss->execute([$taskId, $subName, (int)(bool)($sub['completed'] ?? false), $i]);
        }
    }

    $s = $db->prepare('SELECT * FROM tasks WHERE id = ?');
    $s->execute([$taskId]);
    ok($s->fetch());
    exit();
}

// ── DELETE TASK ────────────────────────────────────────────
if ($method === 'DELETE' && $taskId) {
    $stmt = $db->prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?');
    $stmt->execute([$taskId, $uid]);

    if ($stmt->rowCount()) {
        $log = $db->prepare("INSERT INTO activity_log (user_id, action, task_id) VALUES (?, 'deleted', ?)");
        $log->execute([$uid, $taskId]);
        ok(['deleted' => $taskId]);
    } else {
        fail('Task not found', 404);
    }
    exit();
}

fail('Bad request', 400);
