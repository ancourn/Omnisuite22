# OmniSuite Insights Engine: Architecture & Compliance

## Data Flow

The OmniSuite Insights Engine follows a sophisticated data pipeline that processes user activities while maintaining privacy and security. The flow ensures that all data is processed efficiently and compliantly:

```
User Activity → NATS → Activity Tracker → Burnout Scorer → PostgreSQL → API → UI
```

### Detailed Flow Explanation:

1. **User Activity**: User interactions are captured through the Next.js frontend application
2. **NATS (Message Queue)**: Activities are published as events to NATS with JetStream for reliable delivery
3. **Activity Tracker**: Processes raw activity events, normalizes data, and extracts meaningful patterns
4. **Burnout Scorer**: Applies sophisticated algorithms to calculate burnout risk scores based on activity patterns
5. **PostgreSQL**: Stores processed insights and scores with proper data retention policies
6. **API**: Provides secure access to insights data through RESTful endpoints with proper authentication
7. **UI**: Visualizes insights through dashboards and reports in the Next.js application

### ASCII Diagram:

```
┌─────────────┐     ┌─────────┐     ┌─────────────────┐     ┌─────────────────┐
│             │     │         │     │                 │     │                 │
│  Next.js    ├────►│  NATS   ├────►│ Activity        ├────►│ Burnout         │
│  Frontend   │     │ JetStream│     │ Tracker         │     │ Scorer          │
│             │     │         │     │                 │     │                 │
└─────────────┘     └─────────┘     └─────────────────┘     └─────────────────┘
      ▲                                                     │
      │                                                     │
      │                                                     ▼
┌─────────────┐     ┌─────────┐     ┌─────────────────┐     ┌─────────────────┐
│             │     │         │     │                 │     │                 │
│   Admin     │◄────│  API    │◄────│ PostgreSQL      │◄────│                 │
│   UI        │     │ Gateway │     │ Database        │     │                 │
│             │     │         │     │                 │     │                 │
└─────────────┘     └─────────┘     └─────────────────┘     └─────────────────┘
```

## Burnout Scoring Logic

The Burnout Scorer implements a comprehensive set of rules to evaluate employee well-being and identify potential burnout risks:

### Primary Scoring Rules:

1. **Work Hours Pattern**
   - Score increases for consistent work beyond 10 hours/day
   - High penalty for work sessions after 10 PM
   - Moderate penalty for weekend work exceeding 4 hours

2. **Activity Intensity**
   - High frequency of task switching (>30 switches/hour) increases score
   - Continuous keyboard activity >45 minutes without break adds to risk
   - High meeting density (>4 hours of meetings/day) increases score

3. **Communication Patterns**
   - Decreased communication volume compared to baseline (30% drop)
   - Increased message latency (response time > 2 hours)
   - After-hours communication frequency

4. **Digital Behavior**
   - Excessive tab switching (>50 tabs/day)
   - High error rate in data entry or form submissions
   - Repetitive task patterns indicating automation fatigue

5. **Break Patterns**
   - Missing lunch breaks (no 30+ minute break during workday)
   - Insufficient micro-breaks (<5 minutes every 2 hours)
   - No full-day breaks in the past 14 days

### Score Calculation:
- Scores range from 0-100, with higher values indicating greater burnout risk
- Weighted algorithm based on organizational patterns and individual baselines
- Dynamic adjustment for role-specific expectations and workloads

## Security & Compliance

### Authentication & Authorization

**JWT (JSON Web Tokens)**
- All API requests require valid JWT tokens
- Token expiration: 15 minutes for access tokens, 7 days for refresh tokens
- Claims include: user ID, role, tenant ID, and consent status
- Asymmetric signature using RS256 algorithm

**OpenFGA (Fine-Grained Authorization)**
- Attribute-based access control for insights data
- Policies based on: management hierarchy, HR roles, and consent status
- Time-bound access for temporary roles (e.g., auditors)
- Immutable audit log of all authorization decisions

### Data Privacy Compliance

**GDPR (General Data Protection Regulation)**
- Lawful basis for processing: legitimate interest with privacy safeguards
- Data minimization: only collect necessary activity metrics
- Purpose limitation: data used only for well-being insights
- Storage limitation: 90-day retention by default, configurable per tenant
- Data subject rights: access, rectification, and deletion supported

**DPDP (Digital Personal Data Protection)**
- Explicit consent mechanism through ConsentBanner component
- Data localization options available for regulated jurisdictions
- Regular privacy impact assessments
- Breach notification procedures within 72 hours

### Opt-Out Mechanism

**Employee Privacy Controls**
- One-click opt-out through the consent banner
- Granular control over data collection categories
- Immediate cessation of data processing upon opt-out
- Historical data deletion within 30 days of opt-out
- No penalty or disadvantage for opting out

**Managerial Access Restrictions**
- Managers can only view aggregated team insights
- Individual data accessible only with explicit employee consent
- Automatic anonymization for teams < 5 people
- Regular access reviews and revocation

## FAQs

### Can employees opt out of insights collection?

Yes, employees have complete control over their data. The ConsentBanner component appears on first login, allowing employees to:
- Fully opt out of all insights collection
- Selectively enable/disable specific data categories
- Change their preferences at any time through settings
- Request complete deletion of their historical data

Opting out has no negative impact on employment status, performance reviews, or career opportunities.

### Is screen recording used in the insights collection?

No, OmniSuite does not use screen recording, keylogging, or any invasive monitoring techniques. The system collects only:
- Application usage patterns (which apps are used and for how long)
- Meeting schedules and duration
- Communication volume and timing (not content)
- Task switching frequency
- Break patterns

All data is aggregated and anonymized before processing. The system is designed to respect privacy while still providing valuable insights about organizational well-being.

### How is burnout scoring calculated without invading privacy?

The burnout scoring algorithm focuses on patterns rather than content:
- It analyzes when and how long people work, not what they're working on
- It measures communication frequency, not message content
- It tracks application usage categories, not specific documents or activities
- It compares current patterns to individual baselines, not absolute standards

This approach allows for meaningful insights while maintaining employee privacy and trust.

### Who can access individual insights data?

Access is strictly controlled based on roles and consent:
- Employees can only see their own insights
- Managers see team-level aggregated data (individual data only with explicit consent)
- HR personnel have limited access for intervention purposes
- System administrators have technical access but are monitored and audited

All access is logged and regularly reviewed for compliance.

### How long is insights data retained?

By default, insights data is retained for 90 days, but this is configurable per tenant based on:
- Legal requirements in different jurisdictions
- Organizational policies
- Employee consent preferences

After the retention period, data is automatically and permanently deleted. Employees can also request immediate deletion of their data at any time.