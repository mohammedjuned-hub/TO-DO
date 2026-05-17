<?php
// ============================================================
//  FocusFlow v2 — Database Configuration
//  File: api/config.php
//  
//  Place the entire focusflow-v2/ folder inside:
//    C:\xampp\htdocs\focusflow\       (Windows)
//    /opt/lampp/htdocs/focusflow/     (Linux)
//    /Applications/XAMPP/htdocs/focusflow/  (Mac)
// ============================================================

define('DB_HOST', 'localhost');
define('DB_USER', 'root');        // XAMPP default
define('DB_PASS', '');            // XAMPP default (blank)
define('DB_NAME', 'focusflow');
define('DB_PORT', 3306);

// Session secret (change this to a random string in production)
define('SESSION_SECRET', 'focusflow_secret_2024_change_me');

// CORS — allow requests from same origin
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Content-Type: application/json');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

// ---- Database connection (PDO) ----
function getDB(): PDO {
    static $pdo = null;
    if ($pdo === null) {
        try {
            $dsn = "mysql:host=" . DB_HOST . ";port=" . DB_PORT
                 . ";dbname=" . DB_NAME . ";charset=utf8mb4";
            $pdo = new PDO($dsn, DB_USER, DB_PASS, [
                PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES   => false,
            ]);
        } catch (PDOException $e) {
            http_response_code(500);
            echo json_encode(['error' => 'Database connection failed: ' . $e->getMessage()]);
            exit();
        }
    }
    return $pdo;
}

// ---- Session helpers ----
function startSession(): void {
    if (session_status() === PHP_SESSION_NONE) {
        session_name('focusflow_session');
        session_start();
    }
}

function getCurrentUserId(): int {
    startSession();
    return $_SESSION['user_id'] ?? 0;
}

function requireAuth(): int {
    $uid = getCurrentUserId();
    if (!$uid) {
        http_response_code(401);
        echo json_encode(['error' => 'Unauthorized. Please log in.']);
        exit();
    }
    return $uid;
}

// ---- Response helpers ----
function ok(mixed $data): void {
    echo json_encode(['success' => true, 'data' => $data]);
}

function fail(string $msg, int $code = 400): void {
    http_response_code($code);
    echo json_encode(['success' => false, 'error' => $msg]);
}

// ---- Input helper ----
function input(): array {
    $body = file_get_contents('php://input');
    return json_decode($body, true) ?? [];
}
