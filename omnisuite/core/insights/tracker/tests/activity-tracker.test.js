const ActivityTracker = require('../activity-tracker');

// Mock Winston logger
jest.mock('winston', () => ({
  createLogger: jest.fn(() => ({
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn()
  })),
  format: {
    combine: jest.fn(),
    timestamp: jest.fn(),
    errors: jest.fn(),
    json: jest.fn()
  },
  transports: {
    Console: jest.fn(),
    File: jest.fn()
  }
}));

// Mock NATS
jest.mock('nats', () => ({
  connect: jest.fn(() => ({
    jetstream: jest.fn(() => ({
      streams: {
        add: jest.fn()
      },
      consumers: {
        add: jest.fn()
      },
      subscribe: jest.fn(() => ({
        unsubscribe: jest.fn()
      }))
    })),
    close: jest.fn()
  })),
  StringCodec: {
    encode: jest.fn((data) => ({ toString: () => data })),
    decode: jest.fn((data) => data)
  }
}));

// Mock PostgreSQL
jest.mock('pg', () => ({
  Pool: jest.fn(() => ({
    query: jest.fn(),
    end: jest.fn()
  }))
}));

describe('ActivityTracker', () => {
  let tracker;
  let mockPool;
  let mockNats;

  beforeEach(() => {
    mockPool = {
      query: jest.fn(),
      end: jest.fn()
    };

    mockNats = {
      jetstream: jest.fn(() => ({
        streams: {
          add: jest.fn()
        },
        consumers: {
          add: jest.fn()
        },
        subscribe: jest.fn(() => ({
          unsubscribe: jest.fn()
        }))
      })),
      close: jest.fn()
    };

    const { connect } = require('nats');
    connect.mockResolvedValue(mockNats);

    const { Pool } = require('pg');
    Pool.mockImplementation(() => mockPool);

    tracker = new ActivityTracker();
  });

  describe('initialization', () => {
    it('should initialize successfully', async () => {
      mockPool.query.mockResolvedValue({});
      mockNats.jetstream().streams.add.mockResolvedValue({});
      mockNats.jetstream().consumers.add.mockResolvedValue({});

      await expect(tracker.initialize()).resolves.not.toThrow();
    });

    it('should create database tables on initialization', async () => {
      mockPool.query.mockResolvedValue({});
      mockNats.jetstream().streams.add.mockResolvedValue({});
      mockNats.jetstream().consumers.add.mockResolvedValue({});

      await tracker.initialize();

      expect(mockPool.query).toHaveBeenCalledWith(
        expect.stringContaining('CREATE TABLE IF NOT EXISTS user_hourly_activity')
      );
    });
  });

  describe('message handling', () => {
    it('should validate message structure', () => {
      const validMessage = {
        user_id: 'test-user',
        tenant_id: 'test-tenant',
        app: 'test-app',
        action: 'login',
        timestamp: new Date().toISOString()
      };

      expect(tracker.validateMessage(validMessage)).toBe(true);

      const invalidMessage = {
        user_id: 'test-user',
        tenant_id: 'test-tenant'
        // Missing required fields
      };

      expect(tracker.validateMessage(invalidMessage)).toBe(false);
    });

    it('should add valid activity to batch', () => {
      const activity = {
        user_id: 'test-user',
        tenant_id: 'test-tenant',
        app: 'test-app',
        action: 'login',
        timestamp: '2024-01-01T10:00:00Z'
      };

      tracker.addToBatch(activity);

      expect(tracker.activityBatch.size).toBe(1);
    });

    it('should process batch successfully', async () => {
      const activity = {
        user_id: 'test-user',
        tenant_id: 'test-tenant',
        app: 'test-app',
        action: 'login',
        timestamp: '2024-01-01T10:00:00Z'
      };

      tracker.addToBatch(activity);
      mockPool.query.mockResolvedValue({});

      await tracker.processBatch();

      expect(mockPool.query).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO user_hourly_activity'),
        expect.arrayContaining([
          'test-user',
          'test-tenant',
          expect.any(Date),
          true
        ])
      );
    });
  });

  describe('connection handling', () => {
    it('should handle reconnection with exponential backoff', async () => {
      const connect = require('nats').connect;
      connect.mockRejectedValueOnce(new Error('Connection failed'));
      connect.mockResolvedValueOnce(mockNats);

      mockPool.query.mockResolvedValue({});
      mockNats.jetstream().streams.add.mockResolvedValue({});
      mockNats.jetstream().consumers.add.mockResolvedValue({});

      jest.useFakeTimers();

      await tracker.handleReconnection();

      jest.advanceTimersByTime(2000);

      expect(connect).toHaveBeenCalledTimes(2);

      jest.useRealTimers();
    });
  });

  describe('graceful shutdown', () => {
    it('should cleanup resources on shutdown', async () => {
      tracker.batchInterval = { clearInterval: jest.fn() };
      tracker.subscription = { unsubscribe: jest.fn() };
      tracker.nc = { close: jest.fn() };
      tracker.pool = { end: jest.fn() };

      await tracker.shutdown();

      expect(tracker.batchInterval.clearInterval).toHaveBeenCalled();
      expect(tracker.subscription.unsubscribe).toHaveBeenCalled();
      expect(tracker.nc.close).toHaveBeenCalled();
      expect(tracker.pool.end).toHaveBeenCalled();
    });
  });
});