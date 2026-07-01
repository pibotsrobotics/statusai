import { PrismaClient } from '../node_modules/.prisma/client/index.js'
import bcrypt from 'bcrypt'

const prisma = new PrismaClient()

function daysFromNow(n: number): Date {
  const d = new Date()
  d.setDate(d.getDate() + n)
  d.setHours(0, 0, 0, 0)
  return d
}

function dateAt(daysOffset: number, hour: number, minute = 0): Date {
  const d = new Date()
  d.setDate(d.getDate() + daysOffset)
  d.setHours(hour, minute, 0, 0)
  return d
}

// Sequential ref-id helper that talks to the EntityCounter table directly,
// matching what the API does at runtime.
async function nextRef(type: 'TSK' | 'MTG' | 'RPT'): Promise<string> {
  const c = await prisma.entityCounter.upsert({
    where: { type },
    create: { type, seq: 1 },
    update: { seq: { increment: 1 } },
  })
  return `${type}-${String(c.seq).padStart(4, '0')}`
}

async function main() {
  console.log('🌱  Seeding fresh dataset...')

  // ── Users ─────────────────────────────────────────────────────────────────
  const adminHash = await bcrypt.hash('password123', 10)
  const portalHash = await bcrypt.hash('portal123', 10)

  const admin = await prisma.user.create({
    data: {
      email: 'admin@machine.local',
      passwordHash: adminHash,
      name: 'Admin',
      role: 'admin',
    },
  })
  console.log('  ✓ Admin user: admin@machine.local / password123')

  // ── Clients ───────────────────────────────────────────────────────────────
  const [alice, bob, carol, diana, ethan, frank, grace, hana] = await Promise.all([
    prisma.client.create({ data: { name: 'Alice Mercer', company: 'Mercer Consulting', email: 'alice@mercer.co', phone: '+1-555-0101', notes: 'Primary stakeholder on the Eastside redevelopment. Prefers email over calls.' } }),
    prisma.client.create({ data: { name: 'Bob Tanaka', company: 'Tanaka Architecture', email: 'bob@tanaka.co', phone: '+1-555-0102', notes: 'Lead architect. Site visits every Friday.' } }),
    prisma.client.create({ data: { name: 'Carol Voss', company: 'Voss Media Group', email: 'carol@voss.media', phone: '+1-555-0103', notes: 'Brand champion. Highly engaged in creative reviews.' } }),
    prisma.client.create({ data: { name: 'Diana Osei', company: 'Osei Legal Partners', email: 'diana@oseillp.com', phone: '+1-555-0104', notes: 'IP counsel. Approves all trademark filings.' } }),
    prisma.client.create({ data: { name: 'Ethan Reyes', company: 'Reyes Engineering', email: 'ethan@reyes.eng', phone: '+1-555-0105' } }),
    prisma.client.create({ data: { name: 'Frank Lowe', company: 'Lowe & Associates', email: 'frank@loweassoc.com', phone: '+1-555-0106' } }),
    prisma.client.create({ data: { name: 'Grace Kim', company: 'Kim Ventures', email: 'grace@kimventures.io', phone: '+1-555-0107' } }),
    prisma.client.create({ data: { name: 'Hana Novak', company: 'Novak Digital', email: 'hana@novak.digital' } }),
  ])
  console.log('  ✓ Clients: 8')

  // ── Portal users (link 3 of the clients to login credentials) ─────────────
  const [aliceUser, carolUser, dianaUser] = await Promise.all([
    prisma.user.create({ data: { email: 'alice@mercer.co', passwordHash: portalHash, name: 'Alice Mercer', role: 'client' } }),
    prisma.user.create({ data: { email: 'carol@voss.media', passwordHash: portalHash, name: 'Carol Voss', role: 'client' } }),
    prisma.user.create({ data: { email: 'diana@oseillp.com', passwordHash: portalHash, name: 'Diana Osei', role: 'client' } }),
  ])
  await Promise.all([
    prisma.clientUser.create({ data: { userId: aliceUser.id, clientId: alice.id } }),
    prisma.clientUser.create({ data: { userId: carolUser.id, clientId: carol.id } }),
    prisma.clientUser.create({ data: { userId: dianaUser.id, clientId: diana.id } }),
  ])
  console.log('  ✓ Portal users: 3 (alice / carol / diana — pw: portal123)')

  // ── Main Projects (with new description / startDate / dueDate fields) ─────
  const [mpCommercial, mpBrand, mpLegal] = await Promise.all([
    prisma.mainProject.create({
      data: {
        name: 'Commercial Redevelopment — Eastside',
        colorTag: 'sky',
        status: 'active',
        description: 'Full-block redevelopment delivering retail at street level, four floors of office, and a rooftop terrace. Owner: Mercer Consulting.',
        notes: 'Council planning officer is Janelle Briggs. Site security cards expire end of quarter.',
        startDate: daysFromNow(-90),
        dueDate: daysFromNow(240),
        orderIndex: 0,
      },
    }),
    prisma.mainProject.create({
      data: {
        name: 'Brand Refresh 2025',
        colorTag: 'violet',
        status: 'active',
        description: 'Comprehensive brand overhaul: logo, typography, web presence, marketing collateral. Targeting launch at the Q3 industry summit.',
        notes: 'Creative direction sits with Carol. Frequency: weekly Tuesday review.',
        startDate: daysFromNow(-45),
        dueDate: daysFromNow(60),
        orderIndex: 1,
      },
    }),
    prisma.mainProject.create({
      data: {
        name: 'IP Portfolio Audit',
        colorTag: 'amber',
        status: 'active',
        description: 'Consolidate trademarks, patents, and licensing across all subsidiaries. Identify gaps and risks for board review.',
        notes: 'Filing strategy needs sign-off from Diana before each submission.',
        startDate: daysFromNow(-30),
        dueDate: daysFromNow(120),
        orderIndex: 2,
      },
    }),
  ])
  console.log('  ✓ Main Projects: 3')

  // Link clients to main projects
  await prisma.projectClient.createMany({
    data: [
      { clientId: alice.id, mainProjectId: mpCommercial.id, role: 'owner' },
      { clientId: bob.id, mainProjectId: mpCommercial.id, role: 'stakeholder' },
      { clientId: carol.id, mainProjectId: mpBrand.id, role: 'owner' },
      { clientId: diana.id, mainProjectId: mpLegal.id, role: 'owner' },
      { clientId: frank.id, mainProjectId: mpLegal.id, role: 'stakeholder' },
    ],
  })

  // ── Sub-Projects ──────────────────────────────────────────────────────────
  const [spPlanning, spConstruction, spLogo, spWebsite, spTrademarks, spLicensing] =
    await Promise.all([
      prisma.subProject.create({
        data: {
          mainProjectId: mpCommercial.id,
          name: 'Planning & Permits',
          status: 'active',
          notes: 'Phase 0 — planning, zoning, community consultation.',
          startDate: daysFromNow(-90),
          targetDate: daysFromNow(30),
          orderIndex: 0,
        },
      }),
      prisma.subProject.create({
        data: {
          mainProjectId: mpCommercial.id,
          name: 'Construction Phase 1',
          status: 'active',
          notes: 'Foundations through level 2 structural.',
          startDate: daysFromNow(31),
          targetDate: daysFromNow(180),
          orderIndex: 1,
        },
      }),
      prisma.subProject.create({
        data: {
          mainProjectId: mpBrand.id,
          name: 'Logo & Identity',
          status: 'active',
          notes: 'Primary mark, secondary palette, typography system.',
          startDate: daysFromNow(-30),
          targetDate: daysFromNow(14),
          orderIndex: 0,
        },
      }),
      prisma.subProject.create({
        data: {
          mainProjectId: mpBrand.id,
          name: 'Website Redesign',
          status: 'active',
          notes: 'New design system, CMS migration, content overhaul.',
          startDate: daysFromNow(-10),
          targetDate: daysFromNow(45),
          orderIndex: 1,
        },
      }),
      prisma.subProject.create({
        data: {
          mainProjectId: mpLegal.id,
          name: 'Trademark Search & Filing',
          status: 'active',
          startDate: daysFromNow(-20),
          targetDate: daysFromNow(60),
          orderIndex: 0,
        },
      }),
      prisma.subProject.create({
        data: {
          mainProjectId: mpLegal.id,
          name: 'Licensing Agreement Review',
          status: 'active',
          startDate: daysFromNow(-15),
          targetDate: daysFromNow(40),
          orderIndex: 1,
        },
      }),
    ])
  console.log('  ✓ Sub-Projects: 6')

  // Link clients to sub-projects
  await prisma.projectClient.createMany({
    data: [
      { clientId: alice.id, subProjectId: spPlanning.id, role: 'owner' },
      { clientId: bob.id, subProjectId: spPlanning.id, role: 'stakeholder' },
      { clientId: ethan.id, subProjectId: spPlanning.id, role: 'viewer' },
      { clientId: alice.id, subProjectId: spConstruction.id, role: 'owner' },
      { clientId: bob.id, subProjectId: spConstruction.id, role: 'stakeholder' },
      { clientId: carol.id, subProjectId: spLogo.id, role: 'owner' },
      { clientId: grace.id, subProjectId: spLogo.id, role: 'stakeholder' },
      { clientId: carol.id, subProjectId: spWebsite.id, role: 'owner' },
      { clientId: hana.id, subProjectId: spWebsite.id, role: 'stakeholder' },
      { clientId: diana.id, subProjectId: spTrademarks.id, role: 'owner' },
      { clientId: frank.id, subProjectId: spTrademarks.id, role: 'stakeholder' },
      { clientId: diana.id, subProjectId: spLicensing.id, role: 'owner' },
      { clientId: frank.id, subProjectId: spLicensing.id, role: 'stakeholder' },
    ],
  })

  // ── Tasks (with refIds!) ──────────────────────────────────────────────────
  const now = new Date()

  // Build with refIds so they show up properly in the UI
  const taskSeed: any[] = [
    // Planning & Permits
    { subProjectId: spPlanning.id, title: 'Submit zoning variance application', status: 'done', priority: 'high', dueDate: daysFromNow(-30), resolvedAt: daysFromNow(-28), orderIndex: 0 },
    { subProjectId: spPlanning.id, title: 'Coordinate noise impact assessment', status: 'in_progress', priority: 'high', dueDate: daysFromNow(10), orderIndex: 1 },
    { subProjectId: spPlanning.id, title: 'Community consultation meeting', status: 'monitoring', priority: 'medium', monitoringIntervalDays: 14, monitoringNextCheck: daysFromNow(7), orderIndex: 2 },
    { subProjectId: spPlanning.id, title: 'Traffic study approval from city council', status: 'open', priority: 'medium', dueDate: daysFromNow(25), orderIndex: 3 },
    { subProjectId: spPlanning.id, title: 'Asbestos survey — old warehouse building', status: 'closed', priority: 'urgent', closeReason: 'Survey completed, no asbestos detected.', resolvedAt: daysFromNow(-10), orderIndex: 4 },

    // Construction
    { subProjectId: spConstruction.id, title: 'Finalise contractor shortlist', status: 'in_progress', priority: 'high', dueDate: daysFromNow(14), orderIndex: 0 },
    { subProjectId: spConstruction.id, title: 'Review structural engineering drawings', status: 'open', priority: 'high', dueDate: daysFromNow(20), orderIndex: 1 },
    { subProjectId: spConstruction.id, title: 'Insurance certificate from main contractor', status: 'monitoring', priority: 'medium', monitoringIntervalDays: 30, monitoringNextCheck: daysFromNow(18), orderIndex: 2 },

    // Logo & Identity
    { subProjectId: spLogo.id, title: 'Brief review with Carol', status: 'done', priority: 'high', resolvedAt: daysFromNow(-25), orderIndex: 0 },
    { subProjectId: spLogo.id, title: 'Round 1 concepts presentation', status: 'done', priority: 'high', resolvedAt: daysFromNow(-12), orderIndex: 1 },
    { subProjectId: spLogo.id, title: 'Round 2 refinements', status: 'in_progress', priority: 'high', dueDate: daysFromNow(5), orderIndex: 2 },
    { subProjectId: spLogo.id, title: 'Finalise colour palette & typography', status: 'open', priority: 'medium', dueDate: daysFromNow(8), orderIndex: 3 },

    // Website
    { subProjectId: spWebsite.id, title: 'Sitemap and IA workshop', status: 'done', priority: 'medium', resolvedAt: daysFromNow(-5), orderIndex: 0 },
    { subProjectId: spWebsite.id, title: 'Wireframes — key page templates', status: 'in_progress', priority: 'high', dueDate: daysFromNow(12), orderIndex: 1 },
    { subProjectId: spWebsite.id, title: 'CMS platform selection', status: 'open', priority: 'medium', dueDate: daysFromNow(15), orderIndex: 2 },
    { subProjectId: spWebsite.id, title: 'Copy deck handover from Carol', status: 'monitoring', priority: 'medium', monitoringIntervalDays: 7, monitoringNextCheck: daysFromNow(2), orderIndex: 3 },

    // Trademarks
    { subProjectId: spTrademarks.id, title: 'Clearance search — Class 35 & 42', status: 'in_progress', priority: 'high', dueDate: daysFromNow(10), orderIndex: 0 },
    { subProjectId: spTrademarks.id, title: 'File AU trademark application', status: 'open', priority: 'high', dueDate: daysFromNow(21), orderIndex: 1 },
    { subProjectId: spTrademarks.id, title: 'Madrid Protocol — US & EU designations', status: 'open', priority: 'medium', dueDate: daysFromNow(35), orderIndex: 2 },
    { subProjectId: spTrademarks.id, title: "Respond to examiner's report", status: 'linked_out', priority: 'medium', resolvedAt: daysFromNow(-3), orderIndex: 3 },

    // Licensing
    { subProjectId: spLicensing.id, title: 'Inventory all active licence agreements', status: 'done', priority: 'medium', resolvedAt: daysFromNow(-8), orderIndex: 0 },
    { subProjectId: spLicensing.id, title: 'Flag agreements expiring within 12 months', status: 'in_progress', priority: 'high', dueDate: daysFromNow(7), orderIndex: 1 },
    { subProjectId: spLicensing.id, title: 'Negotiate renewal — SaaS vendor (main CRM)', status: 'monitoring', priority: 'high', monitoringIntervalDays: 21, monitoringNextCheck: daysFromNow(14), orderIndex: 2 },
    { subProjectId: spLicensing.id, title: 'Advise on open-source licence compliance', status: 'open', priority: 'low', dueDate: daysFromNow(45), orderIndex: 3 },

    // Main-project-level
    { mainProjectId: mpBrand.id, title: 'Brand steering committee sign-off', status: 'open', priority: 'urgent', dueDate: daysFromNow(20), orderIndex: 0 },
  ]

  const tasks = await Promise.all(
    taskSeed.map(async (t) => {
      const refId = await nextRef('TSK')
      return prisma.task.create({ data: { ...t, refId } })
    }),
  )
  console.log(`  ✓ Tasks: ${tasks.length}`)

  // ── Task Links ────────────────────────────────────────────────────────────
  await prisma.taskLink.createMany({
    data: [
      { sourceTaskId: tasks[10].id, targetTaskId: tasks[13].id, linkType: 'blocks' },
      { sourceTaskId: tasks[16].id, targetTaskId: tasks[17].id, linkType: 'blocks' },
      { sourceTaskId: tasks[3].id,  targetTaskId: tasks[5].id,  linkType: 'related' },
      { sourceTaskId: tasks[6].id,  targetTaskId: tasks[5].id,  linkType: 'related' },
      { sourceTaskId: tasks[20].id, targetTaskId: tasks[21].id, linkType: 'related' },
    ],
  })
  console.log('  ✓ Task Links: 5')

  // ── Task Updates ──────────────────────────────────────────────────────────
  const taskUpdateData: Array<{
    taskId: string
    actorUserId: string
    body: string
    followUpDate?: Date
    createdAt: Date
  }> = [
    { taskId: tasks[0].id, actorUserId: admin.id, body: 'Application submitted today via the council online portal. Reference number ZV-2025-0412. Confirmation email received.', createdAt: new Date(now.getTime() - 28 * 86400000) },
    { taskId: tasks[0].id, actorUserId: admin.id, body: 'Received written approval from council planning officer. Conditions attached — noise management plan required before construction commences. Marking as done.', createdAt: new Date(now.getTime() - 15 * 86400000) },

    { taskId: tasks[1].id, actorUserId: admin.id, body: 'Engaged AcoustiCore for the assessment. Awaiting their site inspection date — they mentioned next Tuesday.', createdAt: new Date(now.getTime() - 18 * 86400000) },
    { taskId: tasks[1].id, actorUserId: admin.id, body: 'Site inspection done. Draft report expected by end of week.', followUpDate: daysFromNow(3), createdAt: new Date(now.getTime() - 5 * 86400000) },
    { taskId: tasks[1].id, actorUserId: admin.id, body: 'Draft received. Reviewed with Bob — one section needs clarification on nighttime decibel limits. Sent query back to AcoustiCore.', createdAt: new Date(now.getTime() - 2 * 86400000) },

    { taskId: tasks[2].id, actorUserId: admin.id, body: 'First community meeting held. 42 attendees. Concerns raised about construction hours and truck routes. Full minutes sent to Alice.', createdAt: new Date(now.getTime() - 21 * 86400000) },
    { taskId: tasks[2].id, actorUserId: admin.id, body: 'Check-in: council confirmed second consultation session scheduled for next month. Will monitor and confirm agenda two weeks prior.', followUpDate: daysFromNow(7), createdAt: new Date(now.getTime() - 7 * 86400000) },

    { taskId: tasks[5].id, actorUserId: admin.id, body: 'RFQ sent to 6 contractors. Deadline for responses is end of next week.', createdAt: new Date(now.getTime() - 12 * 86400000) },
    { taskId: tasks[5].id, actorUserId: admin.id, body: 'Five responses received. One disqualified — no current insurance certificate. Preparing evaluation matrix.', followUpDate: daysFromNow(5), createdAt: new Date(now.getTime() - 4 * 86400000) },

    { taskId: tasks[7].id, actorUserId: admin.id, body: 'Requested certificate of currency from Blackstone Constructions. Their broker has a 5-day SLA. Monitoring.', createdAt: new Date(now.getTime() - 20 * 86400000) },

    { taskId: tasks[10].id, actorUserId: admin.id, body: 'Carol loved directions A and C from round 1. Discarding B entirely. Direction C to be refined with secondary palette adjustment.', createdAt: new Date(now.getTime() - 10 * 86400000) },
    { taskId: tasks[10].id, actorUserId: admin.id, body: 'Presented round 2 marks to Grace for initial stakeholder gut-check. Positive feedback — proceeding to Carol for final review.', followUpDate: daysFromNow(2), createdAt: new Date(now.getTime() - 3 * 86400000) },

    { taskId: tasks[13].id, actorUserId: admin.id, body: 'IA workshop with Carol and Hana complete. Sitemap agreed: 8 top-level sections. Homepage, Services (sub-pages per offering), Portfolio, Blog, About, Contact, Privacy, T&Cs.', createdAt: new Date(now.getTime() - 8 * 86400000) },
    { taskId: tasks[13].id, actorUserId: admin.id, body: 'Homepage and Services wireframes drafted in Figma. Sharing link sent to Carol for async review before next sync.', followUpDate: daysFromNow(4), createdAt: new Date(now.getTime() - 2 * 86400000) },

    { taskId: tasks[15].id, actorUserId: admin.id, body: 'Carol confirmed she will have draft copy ready by Friday. Will check in then.', followUpDate: daysFromNow(2), createdAt: new Date(now.getTime() - 5 * 86400000) },

    { taskId: tasks[16].id, actorUserId: admin.id, body: 'Instructed trademark attorneys at IP Law Co. to run clearance searches. Estimated 5 business days.', createdAt: new Date(now.getTime() - 10 * 86400000) },
    { taskId: tasks[16].id, actorUserId: admin.id, body: 'Class 35 search clear. Class 42 shows one potentially conflicting mark — "VossMedia" registered in 2019. Seeking counsel opinion.', followUpDate: daysFromNow(3), createdAt: new Date(now.getTime() - 2 * 86400000) },

    { taskId: tasks[19].id, actorUserId: admin.id, body: "Examiner's report issued. Linked this to sub-task in the Trademark Filings tracker. Diana's team handling directly.", createdAt: new Date(now.getTime() - 5 * 86400000) },

    { taskId: tasks[21].id, actorUserId: admin.id, body: 'Pulled all 24 active agreements from the register. Found 4 expiring within 12 months: CRM vendor, design software (2 seats), cloud hosting, NDAs with 3 contractors.', createdAt: new Date(now.getTime() - 7 * 86400000) },
    { taskId: tasks[21].id, actorUserId: admin.id, body: 'CRM vendor renewal is highest priority — over $40k annual. Escalated to Diana. Will start negotiation thread this week.', followUpDate: daysFromNow(3), createdAt: new Date(now.getTime() - 2 * 86400000) },

    { taskId: tasks[22].id, actorUserId: admin.id, body: "Initial call with vendor account manager held. They're proposing a 12% increase citing infra costs. Counter-proposal: lock in 3-year term for 5% increase cap. Waiting on their written offer.", followUpDate: daysFromNow(7), createdAt: new Date(now.getTime() - 14 * 86400000) },
    { taskId: tasks[22].id, actorUserId: admin.id, body: "Written offer received — they've come down to 8%. Diana reviewing internally. Next monitoring check in 3 weeks.", createdAt: new Date(now.getTime() - 3 * 86400000) },

    { taskId: tasks[24].id, actorUserId: admin.id, body: 'Scheduled steering committee session for 3 weeks from now. Carol confirmed attendance. Need logo round 2 and website wireframes ready before this meeting.', followUpDate: daysFromNow(14), createdAt: new Date(now.getTime() - 2 * 86400000) },
  ]

  await Promise.all(taskUpdateData.map((d) => prisma.taskUpdate.create({ data: d })))
  console.log(`  ✓ Task Updates: ${taskUpdateData.length}`)

  // ── Meetings (NEW — past + upcoming) ──────────────────────────────────────
  const meetingSeed: any[] = [
    {
      mainProjectId: mpCommercial.id,
      title: 'Eastside Redevelopment — Weekly Stand-up',
      meetingDate: dateAt(-7, 10, 0),
      attendees: 'Alice Mercer, Bob Tanaka, Admin',
      content: '## Agenda\n- Status of zoning variance\n- Noise assessment findings\n- Community consultation prep\n\n## Decisions\n- Adopt AcoustiCore’s revised mitigation plan.\n- Push next community session to early next month.\n\n## Action items\n- Admin to circulate noise summary by Friday.',
    },
    {
      subProjectId: spLogo.id,
      title: 'Logo Round 2 Review',
      meetingDate: dateAt(-2, 14, 30),
      attendees: 'Carol Voss, Admin',
      content: '## Notes\nCarol approved direction C. Wants secondary palette warmed up. Wordmark spacing to be revisited.\n\n## Next\nRound 3 by end of next week.',
    },
    {
      mainProjectId: mpBrand.id,
      title: 'Brand Steering Committee — Quarterly',
      meetingDate: dateAt(14, 9, 0),
      attendees: 'Carol Voss, Grace Kim, Hana Novak, Admin',
      content: 'Quarterly sign-off on direction, budget, and go-to-market plan.\n\n## Pre-reads\n- Logo round 2 board\n- Website wireframes (Homepage, Services)\n- Marketing collateral roadmap',
    },
    {
      subProjectId: spTrademarks.id,
      title: 'IP Strategy Sync',
      meetingDate: dateAt(3, 11, 0),
      attendees: 'Diana Osei, Frank Lowe, Admin',
      content: '## Topics\n- Class 42 conflict — options\n- Madrid Protocol filing timeline\n- Budget for opposition proceedings (if needed)',
    },
    {
      title: 'All-Hands — Monthly',
      meetingDate: dateAt(10, 16, 0),
      attendees: 'All staff',
      content: 'Standing all-hands. Not tied to a specific project.',
    },
    {
      mainProjectId: mpLegal.id,
      title: 'Licensing Renewal — CRM Vendor Call',
      meetingDate: dateAt(7, 13, 0),
      attendees: 'Diana Osei, Admin, Vendor account manager',
      content: 'Negotiation call. Goal: 3-year term, ≤5% increase cap.',
    },
  ]

  const meetings = await Promise.all(
    meetingSeed.map(async (m) => {
      const refId = await nextRef('MTG')
      return prisma.meeting.create({ data: { ...m, refId } })
    }),
  )
  console.log(`  ✓ Meetings: ${meetings.length}`)

  // ── Reports ───────────────────────────────────────────────────────────────
  const reports = await Promise.all([
    prisma.report.create({
      data: {
        refId: await nextRef('RPT'),
        mainProjectId: mpCommercial.id,
        title: 'Commercial Redevelopment — Monthly Progress (May)',
        periodStart: daysFromNow(-45),
        periodEnd: daysFromNow(-15),
        body: `## Summary\n\nPlanning phase progressing well. Zoning variance approved. Noise impact assessment in final stages.\n\n## Completed\n- Zoning variance application approved (ref ZV-2025-0412)\n- Community consultation session 1 held\n\n## In Progress\n- Noise impact assessment (AcoustiCore)\n- Contractor shortlisting (5 responses received)\n\n## Risks\n- Class 42 trademark conflict may delay signage design\n- Community group requesting additional consultation session\n\n## Next Period\n- Finalise noise report\n- Select contractor shortlist of 3\n- Traffic study submission`,
      },
    }),
    prisma.report.create({
      data: {
        refId: await nextRef('RPT'),
        subProjectId: spLogo.id,
        title: 'Logo & Identity — Round 2 Status Note',
        periodStart: daysFromNow(-14),
        periodEnd: daysFromNow(0),
        body: `## Status\n\nRound 2 refinements underway. Client highly engaged.\n\n## Feedback Summary\n- Direction C confirmed as primary route\n- Secondary palette requires warm neutral to replace existing ochre\n- Wordmark spacing to be revisited\n\n## Next Steps\n- Complete round 2 marks by end of week\n- Present to Carol for sign-off\n- Upon approval, proceed to brand guidelines document`,
      },
    }),
    prisma.report.create({
      data: {
        refId: await nextRef('RPT'),
        mainProjectId: mpLegal.id,
        title: 'IP Portfolio Audit — Mid-Phase Update',
        periodStart: daysFromNow(-30),
        periodEnd: daysFromNow(0),
        body: `## Headlines\n- Trademark clearance: 1 conflict in Class 42; counsel opinion sought\n- Licensing: 4 agreements identified as expiring within 12 months\n- Madrid Protocol filings on track for next quarter\n\n## Recommendations\n- Authorise budget for Class 42 opposition if counsel advises\n- Lock in CRM vendor renewal at ≤5% before end of quarter`,
      },
    }),
  ])
  console.log(`  ✓ Reports: ${reports.length}`)

  // ── Client Requests (NEW — every status type) ─────────────────────────────
  const clientRequests = [
    {
      clientId: alice.id,
      mainProjectId: mpCommercial.id,
      requestType: 'question',
      title: 'When will the next community consultation be scheduled?',
      description: 'Residents are asking. We need a firm date for the newsletter.',
      status: 'pending',
    },
    {
      clientId: carol.id,
      mainProjectId: mpBrand.id,
      requestType: 'meeting',
      title: 'Add a third logo review session before steering committee',
      description: 'Want to walk through round 3 options before the all-hands.',
      status: 'accepted',
      adminNotes: 'Booked for next Friday at 2pm.',
    },
    {
      clientId: carol.id,
      mainProjectId: mpBrand.id,
      requestType: 'task',
      title: 'Apply our brand guidelines to the pitch deck template',
      description: 'New template needed for next Tuesday\'s investor meeting.',
      status: 'in_progress',
    },
    {
      clientId: diana.id,
      mainProjectId: mpLegal.id,
      requestType: 'report',
      title: 'IP audit interim report for the board',
      description: 'Board meeting on the 30th. Need a one-pager + appendix.',
      status: 'completed',
      adminNotes: 'Delivered as RPT-0003. Attached to packet.',
    },
    {
      clientId: bob.id,
      mainProjectId: mpCommercial.id,
      requestType: 'question',
      title: 'Can we accelerate the structural drawings review?',
      description: 'Steel ordering lead time is 14 weeks and we may hit a procurement gap.',
      status: 'pending',
    },
    {
      clientId: alice.id,
      mainProjectId: mpCommercial.id,
      requestType: 'other',
      title: 'Share weekly cost tracker with stakeholder group',
      description: 'Need view-only access for Bob and Ethan.',
      status: 'rejected',
      adminNotes: 'Will share monthly summary instead — weekly view would create noise.',
    },
    {
      clientId: grace.id,
      mainProjectId: mpBrand.id,
      requestType: 'task',
      title: 'Trademark check on new product name “Lumeo”',
      description: 'Want to know if it’s clear before we go to market.',
      status: 'pending',
    },
    {
      clientId: frank.id,
      mainProjectId: mpLegal.id,
      requestType: 'question',
      title: 'Status of the CRM vendor negotiation?',
      description: 'Finance has been asking. Any reason to expect a budget hit?',
      status: 'pending',
    },
  ]

  await Promise.all(
    clientRequests.map((r) => prisma.clientRequest.create({ data: r })),
  )
  console.log(`  ✓ Client Requests: ${clientRequests.length}`)

  console.log('\n✅  Seed complete.')
  console.log('   Admin login:   admin@machine.local  /  password123')
  console.log('   Portal logins: alice@mercer.co | carol@voss.media | diana@oseillp.com  /  portal123')
}

main()
  .catch((e) => { console.error(e); process.exit(1) })
  .finally(() => prisma.$disconnect())
