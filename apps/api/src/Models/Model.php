<?php
/**
 * Base Model Class
 */

namespace App\Models;

use PDO;

abstract class Model
{
    protected PDO $db;
    protected string $table;
    protected string $primaryKey = 'id';

    public function __construct(PDO $db)
    {
        $this->db = $db;
    }

    public function getDb(): PDO
    {
        return $this->db;
    }

    public function findAll(int $limit = 100, int $offset = 0): array
    {
        $stmt = $this->db->prepare(
            "SELECT * FROM {$this->table} ORDER BY created_at DESC LIMIT :limit OFFSET :offset"
        );
        $stmt->bindValue(':limit', $limit, PDO::PARAM_INT);
        $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
        $stmt->execute();
        
        return $stmt->fetchAll();
    }

    public function findById(string $id): ?array
    {
        $stmt = $this->db->prepare(
            "SELECT * FROM {$this->table} WHERE {$this->primaryKey} = :id"
        );
        $stmt->execute(['id' => $id]);
        
        $result = $stmt->fetch();
        return $result ?: null;
    }

    protected function assertValidColumnName(string $column): string
    {
        if (!preg_match('/^[a-zA-Z_][a-zA-Z0-9_]*$/', $column)) {
            throw new \InvalidArgumentException("Invalid column identifier: {$column}");
        }
        return $column;
    }

    public function create(array $data): string
    {
        // Auto-generate UUID for tables using UUID primary keys (all except auto-increment categories)
        if ($this->table !== 'categories' && empty($data[$this->primaryKey])) {
            $data[$this->primaryKey] = $this->generateUuid();
        }

        $safeCols = array_map(fn($col) => $this->assertValidColumnName((string)$col), array_keys($data));
        $columns = implode(', ', $safeCols);
        $placeholders = ':' . implode(', :', $safeCols);
        
        $stmt = $this->db->prepare(
            "INSERT INTO {$this->table} ({$columns}) VALUES ({$placeholders})"
        );
        $stmt->execute($data);
        
        if (isset($data[$this->primaryKey])) {
            return $data[$this->primaryKey];
        }
        
        return (string) $this->db->lastInsertId();
    }

    public function update(string $id, array $data): bool
    {
        $sets = [];
        foreach (array_keys($data) as $key) {
            $safeKey = $this->assertValidColumnName((string)$key);
            $sets[] = "{$safeKey} = :{$safeKey}";
        }
        if (empty($sets)) {
            return false;
        }
        $setString = implode(', ', $sets);
        
        $data['id'] = $id;
        // removed updated_at = CURRENT_TIMESTAMP explicit call as MySQL handles it with ON UPDATE
        $stmt = $this->db->prepare(
            "UPDATE {$this->table} SET {$setString} WHERE {$this->primaryKey} = :id"
        );
        
        return $stmt->execute($data);
    }

    public function delete(string $id): bool
    {
        $stmt = $this->db->prepare(
            "DELETE FROM {$this->table} WHERE {$this->primaryKey} = :id"
        );
        
        return $stmt->execute(['id' => $id]);
    }

    public function count(string $where = '1=1', array $params = []): int
    {
        $stmt = $this->db->prepare(
            "SELECT COUNT(*) FROM {$this->table} WHERE {$where}"
        );
        $stmt->execute($params);
        
        return (int) $stmt->fetchColumn();
    }

    protected function generateUuid(): string 
    {
        return sprintf(
            '%04x%04x-%04x-%04x-%04x-%04x%04x%04x',
            mt_rand(0, 0xffff), mt_rand(0, 0xffff),
            mt_rand(0, 0xffff),
            mt_rand(0, 0x0fff) | 0x4000,
            mt_rand(0, 0x3fff) | 0x8000,
            mt_rand(0, 0xffff), mt_rand(0, 0xffff), mt_rand(0, 0xffff)
        );
    }
}
