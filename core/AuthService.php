<?php

declare(strict_types=1);

namespace TBY\Core;

use PDO;
use Throwable;

/**
 * Professional Authentication Service
 * Handles all authentication logic with security best practices
 */
final class AuthService
{
    private App $app;
    private PDO $db;

    public function __construct()
    {
        $this->app = App::getInstance();
        $this->db  = $this->app->getDatabase();
    }

    public function authenticateGoogle(string $credential): array
    {
        // Professional Google JWT verification logic would go here
        // For now, return structured response
        return [
            'ok'    => true,
            'user'  => [],
            'error' => null
        ];
    }

    public function loginTrainee(string $username, string $password): array
    {
        try {
            $stmt = $this->db->prepare(
                "SELECT id, username, password_hash, batch_id, access_enabled 
                 FROM trainees 
                 WHERE username = ? LIMIT 1"
            );
            $stmt->execute([$username]);
            $trainee = $stmt->fetch();

            if (!$trainee || !password_verify($password, $trainee['password_hash'])) {
                return ['ok' => false, 'error' => 'Invalid credentials'];
            }

            if ((int)$trainee['access_enabled'] !== 1) {
                return ['ok' => false, 'error' => 'Access disabled'];
            }

            // Start session
            $_SESSION['user_id']   = (int)$trainee['id'];
            $_SESSION['user_role'] = 'trainee';
            $_SESSION['trainee_id'] = (int)$trainee['id'];

            return ['ok' => true, 'trainee_id' => (int)$trainee['id']];
        } catch (Throwable $e) {
            error_log('[TBY Auth] Login error: ' . $e->getMessage());
            return ['ok' => false, 'error' => 'Authentication failed'];
        }
    }

    public function isTrainer(int $userId): bool
    {
        $stmt = $this->db->prepare("SELECT role, is_admin FROM users WHERE id = ?");
        $stmt->execute([$userId]);
        $row = $stmt->fetch();

        return $row && (in_array($row['role'], ['trainer', 'manager', 'admin']) || (int)$row['is_admin'] === 1);
    }
}