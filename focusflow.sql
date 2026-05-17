-- ============================================================
--  FocusFlow v2 — MySQL Database Schema
--  Import this file via phpMyAdmin or run:
--    mysql -u root -p < focusflow.sql
-- ============================================================

CREATE DATABASE IF NOT EXISTS focusflow CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE focusflow;

-- -----------------------------------------------
--  USERS table (login system)
-- -----------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  username    VARCHAR(50)  NOT NULL UNIQUE,
  email       VARCHAR(120) NOT NULL UNIQUE,
  password    VARCHAR(255) NOT NULL,          -- bcrypt hash
  avatar      VARCHAR(10)  DEFAULT '🧑‍💻',
  dark_mode   TINYINT(1)   DEFAULT 0,
  created_at  DATETIME     DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- -----------------------------------------------
--  TASKS table
-- -----------------------------------------------
CREATE TABLE IF NOT EXISTS tasks (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT          NOT NULL,
  name        VARCHAR(150) NOT NULL,
  description TEXT,
  category    ENUM('studies','health','skills') NOT NULL,
  time_frame  ENUM('daily','weekly','monthly')  NOT NULL,
  priority    ENUM('low','medium','high')        NOT NULL DEFAULT 'medium',
  due_date    DATE,
  completed   TINYINT(1)   DEFAULT 0,
  sort_order  INT          DEFAULT 0,
  created_at  DATETIME     DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_user_cat (user_id, category),
  INDEX idx_user_completed (user_id, completed)
) ENGINE=InnoDB;

-- -----------------------------------------------
--  NOTES table (sticky notes per task)
-- -----------------------------------------------
CREATE TABLE IF NOT EXISTS notes (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  task_id     INT          NOT NULL,
  user_id     INT          NOT NULL,
  content     TEXT         NOT NULL,
  created_at  DATETIME     DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- -----------------------------------------------
--  ACTIVITY LOG table (streak tracking)
-- -----------------------------------------------
CREATE TABLE IF NOT EXISTS activity_log (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT          NOT NULL,
  action      ENUM('created','completed','deleted') NOT NULL,
  task_id     INT,
  logged_at   DATETIME     DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_user_date (user_id, logged_at)
) ENGINE=InnoDB;

-- -----------------------------------------------
--  SUBTASKS table
-- -----------------------------------------------
CREATE TABLE IF NOT EXISTS subtasks (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  task_id     INT          NOT NULL,
  name        VARCHAR(150) NOT NULL,
  completed   TINYINT(1)   DEFAULT 0,
  sort_order  INT          DEFAULT 0,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- -----------------------------------------------
--  Sample demo user  (password = "demo1234")
-- -----------------------------------------------
INSERT IGNORE INTO users (username, email, password, avatar) VALUES
('demo', 'demo@focusflow.app', '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', '🎓');
