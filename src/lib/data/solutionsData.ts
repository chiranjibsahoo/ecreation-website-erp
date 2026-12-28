export interface SeoSolutionPage {
  slug: string;
  title: string;
  headline: string;
  subheadline: string;
  locationBadge: string;
  metaTitle: string;
  metaDescription: string;
  keywords: string[];
  heroImage: string;
  highlights: { label: string; value: string }[];
  modules: string[];
  relatedProjectSlug: string;
  relatedProjectTitle: string;
  faqs: { q: string; a: string }[];
}

export const SEO_SOLUTIONS_DATA: SeoSolutionPage[] = [
  {
    slug: 'custom-erp-software-india',
    title: 'Custom ERP & Office Automation Software India',
    headline: 'Custom ERP & Office Automation Software Built for Indian Businesses',
    subheadline:
      'Replace fragmented Excel sheets and rigid off-the-shelf software with a fast, GST-ready cloud ERP unifying billing, inventory, HR attendance, and multi-branch operations.',
    locationBadge: 'PAN-INDIA CLOUD ERP · NOIDA ENGINEERING',
    metaTitle: 'Custom ERP Software India | Office Automation & GST Billing ERP',
    metaDescription:
      'Bespoke Cloud ERP and Office Automation software in India by Ecreation IT Solution. GST billing, inventory, HR payroll, QR dispatch, and role-based access with 100% code ownership.',
    keywords: [
      'custom ERP software India',
      'office automation software India',
      'GST billing ERP software',
      'manufacturing QR ERP',
      'Ecreation IT Solution ERP'
    ],
    heroImage: '/images/showcase/erp-automation-showcase.jpg',
    highlights: [
      { label: 'Implementation Discount', value: 'Flat 25% OFF' },
      { label: 'Live Demo Sprint', value: '7 Days' },
      { label: 'Source Code & Data', value: '100% Yours' },
      { label: 'Free Cloud Support', value: '1 Full Year' }
    ],
    modules: [
      'Automated GST Invoicing, E-Way Bill & Tally/Excel Import',
      'Multi-Warehouse Stock, QR Batch Dispatch & Vendor Purchase Orders',
      'Role-Based Access Control (Admin, Accountant, Field Staff, Director)',
      'Live P&L Analytics, Pending Receivable Alerts & WhatsApp Notifications',
      'Mobile-Friendly Web Portal & Android Companion App Support'
    ],
    relatedProjectSlug: 'duragrit-qr-erp',
    relatedProjectTitle: 'Duragrit Industrial QR Dispatch & Inventory ERP',
    faqs: [
      {
        q: 'Can you migrate our existing Tally or Excel records into the custom ERP?',
        a: 'Yes. We provide complete structured data migration from Tally XML/CSV and Excel sheets with validation checks so you lose zero historical ledger or inventory data.'
      },
      {
        q: 'Are there per-user monthly license fees like Zoho or SAP?',
        a: 'No recurring per-seat SaaS fees. We deploy the custom ERP on your own cloud account with full source-code ownership and unlimited internal staff logins.'
      }
    ]
  },
  {
    slug: 'rwa-society-management-software',
    title: 'RWA & Apartment Society Financial Dashboard',
    headline: 'Transparent RWA Society Billing, Maintenance & Expense Portal',
    subheadline:
      'Built for Indian RWAs and apartment associations — track flat-wise maintenance dues, vendor expenses, sinking funds, and instant resident receipts with 100% audit clarity.',
    locationBadge: 'RWA & HOUSING SOCIETY PORTALS · INDIA',
    metaTitle: 'RWA & Apartment Society Management Software India | Ecreation IT Solution',
    metaDescription:
      'Custom RWA financial dashboard and apartment management portal. Flat-wise maintenance billing, online receipts, transparent expense ledgers, and committee reports.',
    keywords: [
      'RWA society management software',
      'apartment maintenance billing portal',
      'housing society accounting software India',
      'RWA financial dashboard'
    ],
    heroImage: '/images/projects/rwa-financial-dashboard.png',
    highlights: [
      { label: 'Monthly Reconciliation', value: '10x Faster' },
      { label: 'Flat Dues Tracking', value: 'Real-Time' },
      { label: 'Audit Transparency', value: '100% Ledger' },
      { label: 'Resident Access', value: 'Mobile Ready' }
    ],
    modules: [
      'Flat-Wise Maintenance, Arrears & Advance Payment Ledger',
      'One-Click Digital Receipt PDFs & Defaulter Reminder Alerts',
      'Monthly Society Income vs. Vendor Expense Charts & Audit Exports',
      'Committee Role Approvals (President, Treasurer, Facility Manager)',
      'Notice Board, Complaint Tickets & Resident Directory Portal'
    ],
    relatedProjectSlug: 'rwa-financial-dashboard',
    relatedProjectTitle: 'Maa Katyayni Apartment – RWA Financial Dashboard',
    faqs: [
      {
        q: 'Can residents log in to download their own maintenance receipts and view society expenses?',
        a: 'Yes! Residents get read-only mobile access to their payment history, downloaded receipts, and approved monthly expense summaries.'
      },
      {
        q: 'Can it handle variable maintenance rates by 2BHK, 3BHK, or commercial shops?',
        a: 'Yes, billing rules support per-sq-ft, flat-type slabs, water/electricity add-ons, and automatic late-fee calculation.'
      }
    ]
  },
  {
    slug: 'school-erp-software-delhi-ncr',
    title: 'Multi-Campus School & Coaching ERP Delhi-NCR',
    headline: 'School, Coaching & EdTech Management ERP for Delhi-NCR & India',
    subheadline:
      'Unify student admissions, automated fee receipts, teacher attendance, report cards, and parent communication across one or multiple campuses.',
    locationBadge: 'SCHOOL & COACHING ERP · DELHI-NCR',
    metaTitle: 'School ERP & Coaching Management Software Delhi-NCR | Ecreation IT',
    metaDescription:
      'Multi-campus School ERP and coaching software in Delhi-NCR. Online fee collection, student attendance, exam report cards, parent portal, and live fee defaulters tracking.',
    keywords: [
      'school ERP software Delhi NCR',
      'coaching institute management software Noida',
      'student fee management portal',
      'multi campus school ERP India'
    ],
    heroImage: '/images/projects/nsfs-erp.svg',
    highlights: [
      { label: 'Fee Collection Speed', value: 'Zero Queue' },
      { label: 'Campus Sync', value: 'Multi-Branch' },
      { label: 'Parent Updates', value: 'Instant' },
      { label: 'Launch Offer', value: 'Flat 25% OFF' }
    ],
    modules: [
      'Online Admission Enquiries, Student Profiles & Document Vault',
      'Automated Monthly/Quarterly Fee Challans, UPI/Razorpay Links & Receipts',
      'Class-Wise Attendance, Timetable & Exam Marks / Report Card Generator',
      'Teacher Payroll, Leave Management & Principal Analytics Dashboard',
      'Student Study Focus & Practice Tracking Companion Workflows'
    ],
    relatedProjectSlug: 'nsfs-education-erp',
    relatedProjectTitle: 'NSFS Multi-Campus School Operations ERP',
    faqs: [
      {
        q: 'Does your School ERP support multiple branches under one Trustee login?',
        a: 'Yes. Trustees and Management get a unified HQ view across all campuses while Principals and Accountants operate strictly within their assigned branch.'
      },
      {
        q: 'How quickly can our school go live before the new academic session?',
        a: 'Core admission, fee, and attendance modules go live within 2 to 3 weeks including complete Excel student list import and staff training.'
      }
    ]
  },
  {
    slug: 'website-design-company-noida',
    title: 'Website Design & Next.js Development Noida',
    headline: 'High-Speed Website Design, SEO & E-Commerce Engineering in Noida',
    subheadline:
      'Stand out from generic WordPress templates with a sub-second Next.js website engineered for Google #1 SEO rankings, luxury mobile responsiveness, and higher lead conversions.',
    locationBadge: 'SECTOR 62, NOIDA · DELHI-NCR & GLOBAL',
    metaTitle: 'Website Design & Next.js Web Development Company Noida | Ecreation IT',
    metaDescription:
      'Custom corporate website design, e-commerce portals, and Google SEO architecture in Sector 62, Noida. Fast Next.js builds with Admin CMS, 1-year free hosting, and 25% launch discount.',
    keywords: [
      'website design company Noida',
      'Next.js development company Delhi NCR',
      'custom business website Noida Sector 62',
      'SEO friendly web development India'
    ],
    heroImage: '/images/showcase/web-design-showcase.jpg',
    highlights: [
      { label: 'PageSpeed Focus', value: 'Sub-1s Load' },
      { label: 'Hosting + SSL', value: '1 Year Free' },
      { label: 'Delivery Timeline', value: '7–14 Days' },
      { label: 'Special Discount', value: '25% OFF' }
    ],
    modules: [
      '100% Custom Responsive UI/UX for Mobile, Tablet & Desktop Browsers',
      'Built-In Technical SEO: Schema.org JSON-LD, XML Sitemaps, RSS & Clean Canonicals',
      'Lead Capture Forms, Instant Email Alerts, Admin Dashboard & Auto-Blog CMS',
      'E-Commerce Product Catalogs, Cart, Razorpay/Stripe & Order Tracking',
      'Hardened Security Headers, Anti-Spam Filtering & 99.99% Edge Uptime'
    ],
    relatedProjectSlug: 'study-tracker-lockon',
    relatedProjectTitle: 'Study Tracker Lockon — High-Speed Web Application',
    faqs: [
      {
        q: 'Why choose custom Next.js over slow shared WordPress themes?',
        a: 'Next.js serves pre-rendered edge pages in milliseconds without vulnerable plugins, giving you superior Google Core Web Vitals, tighter security, and higher enquiry conversion.'
      },
      {
        q: 'Can we edit blogs, projects, and service details ourselves after launch?',
        a: 'Yes. Every website ships with a clean, password-protected Admin Portal so your team can update articles, portfolio items, and leads anytime.'
      }
    ]
  }
];
