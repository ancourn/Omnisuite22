const BurnoutScorer = require('../burnout-scorer');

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
      publish: jest.fn()
    })),
    close: jest.fn()
  })),
  StringCodec: {
    encode: jest.fn((data) => ({ toString: () => JSON.stringify(data) }))
  }
}));

// Mock Knex
jest.mock('knex', () => {
  const mockKnex = jest.fn(() => ({
    select: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    whereBetween: jest.fn().mockReturnThis(),
    groupBy: jest.fn().mockReturnThis(),
    join: jest.fn().mockReturnThis(),
    first: jest.fn(),
    insert: jest.fn().mockReturnThis(),
    onConflict: jest.fn().mockReturnThis(),
    merge: jest.fn().mockReturnThis(),
    returning: jest.fn().mockResolvedValue([{ id: 1 }]),
    destroy: jest.fn()
  }));

  mockKnex.raw = jest.fn();
  return mockKnex;
});

describe('BurnoutScorer', () => {
  let scorer;
  let mockKnex;
  let mockNats;

  beforeEach(() => {
    mockKnex = require('knex')();
    mockNats = {
      jetstream: jest.fn(() => ({
        publish: jest.fn()
      })),
      close: jest.fn()
    };

    const { connect } = require('nats');
    connect.mockResolvedValue(mockNats);

    scorer = new BurnoutScorer();
    scorer.knex = mockKnex;
    scorer.js = mockNats.jetstream();
  });

  describe('risk calculation', () => {
    it('should calculate high risk for >50 hours/week', () => {
      const activityData = [
        { hour: new Date('2024-01-01T09:00:00Z') },
        { hour: new Date('2024-01-01T10:00:00Z') },
        // Add 48 more hours to exceed 50
        ...Array.from({ length: 48 }, (_, i) => ({
          hour: new Date(`2024-01-01T${11 + i}:00:00Z`)
        }))
      ];

      const vacationRecords = [];
      const weekStart = new Date('2024-01-01T00:00:00Z');
      const weekEnd = new Date('2024-01-07T23:59:59Z');

      const analysis = scorer.calculateBurnoutRisk(activityData, vacationRecords, weekStart, weekEnd);

      expect(analysis.risk_level).toBe('high');
      expect(analysis.triggers).toContain('high_hours_over_50');
      expect(analysis.score).toBeGreaterThanOrEqual(40);
    });

    it('should calculate medium risk for >45 hours + >10 after-hours', () => {
      const activityData = [
        // 46 hours total
        ...Array.from({ length: 46 }, (_, i) => ({
          hour: new Date(`2024-01-01T${9 + i}:00:00Z`)
        })),
        // 11 after-hours (after 8 PM or before 6 AM)
        { hour: new Date('2024-01-01T21:00:00Z') },
        { hour: new Date('2024-01-01T22:00:00Z') },
        ...Array.from({ length: 9 }, (_, i) => ({
          hour: new Date(`2024-01-02T0${i}:00:00Z`)
        }))
      ];

      const vacationRecords = [];
      const weekStart = new Date('2024-01-01T00:00:00Z');
      const weekEnd = new Date('2024-01-07T23:59:59Z');

      const analysis = scorer.calculateBurnoutRisk(activityData, vacationRecords, weekStart, weekEnd);

      expect(analysis.risk_level).toBe('medium');
      expect(analysis.triggers).toContain('high_hours_with_excessive_after_hours');
      expect(analysis.score).toBeGreaterThanOrEqual(30);
    });

    it('should calculate high risk for 3+ consecutive inactive days without vacation', () => {
      const activityData = [
        // Active only on Monday and Tuesday
        { hour: new Date('2024-01-01T09:00:00Z') },
        { hour: new Date('2024-01-01T10:00:00Z') },
        { hour: new Date('2024-01-02T09:00:00Z') },
        { hour: new Date('2024-01-02T10:00:00Z') }
      ];

      const vacationRecords = [];
      const weekStart = new Date('2024-01-01T00:00:00Z');
      const weekEnd = new Date('2024-01-07T23:59:59Z');

      const analysis = scorer.calculateBurnoutRisk(activityData, vacationRecords, weekStart, weekEnd);

      expect(analysis.risk_level).toBe('high');
      expect(analysis.triggers).toContain('consecutive_inactive_days_no_vacation');
      expect(analysis.score).toBeGreaterThanOrEqual(50);
    });

    it('should not calculate high risk for inactive days with vacation', () => {
      const activityData = [
        // Active only on Monday and Tuesday
        { hour: new Date('2024-01-01T09:00:00Z') },
        { hour: new Date('2024-01-01T10:00:00Z') },
        { hour: new Date('2024-01-02T09:00:00Z') },
        { hour: new Date('2024-01-02T10:00:00Z') }
      ];

      const vacationRecords = [
        {
          start_date: new Date('2024-01-03'),
          end_date: new Date('2024-01-05'),
          status: 'approved'
        }
      ];

      const weekStart = new Date('2024-01-01T00:00:00Z');
      const weekEnd = new Date('2024-01-07T23:59:59Z');

      const analysis = scorer.calculateBurnoutRisk(activityData, vacationRecords, weekStart, weekEnd);

      expect(analysis.risk_level).not.toBe('high');
      expect(analysis.triggers).not.toContain('consecutive_inactive_days_no_vacation');
    });
  });

  describe('getConsecutiveInactiveDays', () => {
    it('should correctly identify consecutive inactive days', () => {
      const activityData = [
        { hour: new Date('2024-01-01T09:00:00Z') }, // Monday
        { hour: new Date('2024-01-02T09:00:00Z') }, // Tuesday
        // No activity Wednesday, Thursday, Friday
      ];

      const weekStart = new Date('2024-01-01T00:00:00Z');
      const weekEnd = new Date('2024-01-07T23:59:59Z');

      const consecutiveDays = scorer.getConsecutiveInactiveDays(activityData, weekStart, weekEnd);

      expect(consecutiveDays).toBe(3);
    });

    it('should return 0 for no consecutive inactive days', () => {
      const activityData = [
        { hour: new Date('2024-01-01T09:00:00Z') }, // Monday
        { hour: new Date('2024-01-02T09:00:00Z') }, // Tuesday
        { hour: new Date('2024-01-03T09:00:00Z') }, // Wednesday
        { hour: new Date('2024-01-04T09:00:00Z') }, // Thursday
        { hour: new Date('2024-01-05T09:00:00Z') }, // Friday
      ];

      const weekStart = new Date('2024-01-01T00:00:00Z');
      const weekEnd = new Date('2024-01-07T23:59:59Z');

      const consecutiveDays = scorer.getConsecutiveInactiveDays(activityData, weekStart, weekEnd);

      expect(consecutiveDays).toBe(0);
    });
  });

  describe('saveInsightSummary', () => {
    it('should save insight summary to database', async () => {
      const analysis = {
        risk_level: 'high',
        score: 85,
        triggers: ['high_hours_over_50']
      };

      const userId = 'test-user';
      const tenantId = 'test-tenant';
      const weekStart = new Date('2024-01-01T00:00:00Z');

      await scorer.saveInsightSummary(userId, tenantId, weekStart, analysis);

      expect(mockKnex.insert).toHaveBeenCalledWith({
        user_id: userId,
        tenant_id: tenantId,
        week: weekStart,
        risk_level: analysis.risk_level,
        score: analysis.score,
        triggers: JSON.stringify(analysis.triggers),
        created_at: expect.any(Date),
        updated_at: expect.any(Date)
      });
    });
  });

  describe('emitHighRiskAlert', () => {
    it('should emit alert to NATS for high risk users', async () => {
      const analysis = {
        risk_level: 'high',
        score: 85,
        triggers: ['high_hours_over_50']
      };

      const userId = 'test-user';
      const tenantId = 'test-tenant';

      await scorer.emitHighRiskAlert(userId, tenantId, analysis);

      expect(mockNats.publish).toHaveBeenCalledWith(
        'insights.alert.high-risk',
        expect.any(Object)
      );
    });

    it('should not emit alert for non-high risk users', async () => {
      const analysis = {
        risk_level: 'medium',
        score: 35,
        triggers: ['high_hours_with_excessive_after_hours']
      };

      const userId = 'test-user';
      const tenantId = 'test-tenant';

      await scorer.emitHighRiskAlert(userId, tenantId, analysis);

      expect(mockNats.publish).not.toHaveBeenCalled();
    });
  });

  describe('graceful shutdown', () => {
    it('should cleanup resources on shutdown', async () => {
      scorer.dailyJob = { clearInterval: jest.fn() };
      scorer.nc = { close: jest.fn() };
      scorer.knex = { destroy: jest.fn() };

      await scorer.shutdown();

      expect(scorer.dailyJob.clearInterval).toHaveBeenCalled();
      expect(scorer.nc.close).toHaveBeenCalled();
      expect(scorer.knex.destroy).toHaveBeenCalled();
    });
  });
});