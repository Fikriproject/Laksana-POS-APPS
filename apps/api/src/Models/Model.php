<?php
/**
 * Base Model Class (Multi-Tenant Store-Scoped + Column Identifier Guard)
 */

namespace App\Models;

use PDO;
use App\Config\TenantContext;

abstract class Model
{
    protected PDO $db;
    protected string $table;
    protected string $primaryKey = 'id';
    protected bool $storeScoped = true;
    protected ?string $storeIdOverride = null;

    public function __construct(PDO $db)
    {
        $this->db = $db;
    }

    public function getDb(): PDO
    {
        return $this->db;
    }

    public function setStoreId(string $storeId): void
    {
        $this->storeIdOverride = trim($storeId);
    }

    public function getStoreId(): string
    {
        if ($this->storeIdOverride !== null && $this->storeIdOverride !== '') {
            return $this->storeIdOverride;
        }
        return TenantContext::getStoreId();
    }

    protected function assertValidColumnName(string $column): string
    {
        if (!preg_match('/^[a-zA-Z_][a-zA-Z0-9_]*$/', $column)) {
            throw new \InvalidArgumentException("Invalid column identifier: {$column}");
        }
        return $column;
    }

    public function findAll(int $limit = 100, int $offset = 0): array
    {
        $where = $this->storeScoped ? 'WHERE store_id = :__store_id' : '';
        $stmt = $this->db->prepare(
            "SELECT * FROM {$this->table} {$where} ORDER BY created_at DESC LIMIT :limit OFFSET :offset"
        );
        if ($this->storeScoped) {
            $stmt->bindValue(':__store_id', $this->getStoreId());
        }
        $stmt->bindValue(':limit', $limit, PDO::PARAM_INT);
        $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
        $stmt->execute();

        return $stmt->fetchAll();
    }

    public function findById(string $id): ?array
    {
        $sql = "SELECT * FROM {$this->table} WHERE {$this->primaryKey} = :id";
        $params = ['id' => $id];

        if ($this->storeScoped) {
            $sql .= " AND store_id = :__store_id";
            $params['__store_id'] = $this->getStoreId();
        }

        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);

        $result = $stmt->fetch();
        return $result ?: null;
    }

    public function create(array $data): string
    {
        // Auto-generate UUID for tables using UUID primary keys (all except auto-increment categories)
        if ($this->table !== 'categories' && empty($data[$this->primaryKey])) {
            $data[$this->primaryKey] = $this->generateUuid();
        }

        if ($this->storeScoped && empty($data['store_id'])) {
            $data['store_id'] = $this->getStoreId();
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

        $data['__pk_id'] = $id;
        $sql = "UPDATE {$this->table} SET {$setString} WHERE {$this->primaryKey} = :__pk_id";
        if ($this->storeScoped) {
            $sql .= " AND store_id = :__store_id";
            $data['__store_id'] = $this->getStoreId();
        }

        $stmt = $this->db->prepare($sql);
        return $stmt->execute($data);
    }

    public function delete(string $id): bool
    {
        $sql = "DELETE FROM {$this->table} WHERE {$this->primaryKey} = :id";
        $params = ['id' => $id];

        if ($this->storeScoped) {
            $sql .= " AND store_id = :__store_id";
            $params['__store_id'] = $this->getStoreId();
        }

        $stmt = $this->db->prepare($sql);
        return $stmt->execute($params);
    }

    public function count(string $where = '1=1', array $params = []): int
    {
        if ($this->storeScoped) {
            if (!empty($params) && array_is_list($params)) {
                $where = "({$where}) AND store_id = ?";
                $params[] = $this->getStoreId();
            } else {
                $where = "({$where}) AND store_id = :__store_id";
                $params['__store_id'] = $this->getStoreId();
            }
        }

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
