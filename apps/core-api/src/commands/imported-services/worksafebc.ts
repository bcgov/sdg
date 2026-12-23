import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const worksafebc: ImportedService = {
  id: '54f9353c-12c0-4301-95a4-8fbe15a6f103',
  content: {
    name: { en: 'WorkSafeBC' },
    description: {
      en: "Use a WorkSafeBC online services account to deal with a workplace injury claim or your business's WorkSafeBC insurance.\n\nWhat you can do depends on who you are:\n\n- Injured workers can report an injury, check a claim, read letters and reports, upload documents, ask for reimbursement and set up direct deposit.\n- Employers can report payroll, pay premiums, check their clearance status, report an injury and see health and safety data.\n- Health care and service providers can check the status of payments. Some can also submit invoices.\n\nYou first create your own online services profile, then link it to your claim, business or provider account. You can sign up with an email address and password, or sign in with the BC Services Card or Interac verification service. Accounts can't be shared, but an administrator can give other people access.",
    },
    hasCompetentAuthority: [ORGANIZATIONS.worksafebc],
    addressee: ['workers-and-job-seekers', 'businesses'],
    spatial: ['british-columbia'],
    isGroupedBy: ['getting-sick-or-injured', 'hiring-people'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Log in to online services or create an account.' },
        sdg: { accessURL: 'https://op.online.worksafebc.com' },
      },
      {
        type: 'online',
        description: {
          en: 'Step-by-step instructions for setting up an account, for workers, employers and providers.',
        },
        sdg: { accessURL: 'https://www.worksafebc.com/en/help-centre/online-services/getting-started' },
      },
      {
        type: 'online',
        description: {
          en: "Upload documents to a claim file without an account. Some forms, such as reimbursement requests and injury reports, can't be sent this way.",
        },
        sdg: { accessURL: 'https://claimsuploader.online.worksafebc.com/' },
      },
      {
        type: 'phone',
        description: {
          en: 'Report a workplace injury or ask about a claim. Call 604-231-8888 in the Lower Mainland or 1-888-967-5377 toll-free in Canada.',
        },
        openingHours: { en: 'Monday to Friday, 8 a.m. to 6 p.m.' },
      },
    ],
    holdsRequirement: [
      {
        type: 'employment',
        description: {
          en: 'Injured workers can create an account to report a workplace injury, or link an account to a claim they already have.',
        },
      },
      {
        type: 'licence-or-registration',
        description: {
          en: 'Employers must be registered for WorkSafeBC insurance coverage before they can use the employer services.',
        },
      },
      {
        type: 'licence-or-registration',
        description: { en: 'Health care and service providers need a WorkSafeBC or MSP payee number.' },
      },
      {
        type: 'other',
        description: { en: 'A representative can use online services on behalf of an injured worker.' },
      },
    ],
    hasInputType: [
      {
        description: { en: 'For injured workers with a claim. It is at the top of most letters WorkSafeBC sends you.' },
        sdg: { customName: { en: 'Customer Care number' } },
      },
      {
        description: {
          en: 'For injured workers linking a claim. You can verify who you are with the BC Services Card or Interac verification service, or use your Personal Access number.',
        },
        sdg: { customName: { en: 'Proof of identity or Personal Access number' } },
      },
      {
        description: { en: 'For employers. It has 6 or 9 digits.' },
        sdg: { customName: { en: 'WorkSafeBC account number' } },
      },
      {
        description: {
          en: "For employers. You need one of these to become an administrator of your business's online account.",
        },
        sdg: { customName: { en: 'Payroll report ID or Internet Application Reference Number' } },
      },
      {
        description: {
          en: 'For health care and service providers. Have your WorkSafeBC or MSP payee number, and the claim number and last name of an injured worker you served recently.',
        },
        sdg: { customName: { en: 'Payee number and claim details' } },
      },
    ],
    produces: [
      {
        type: 'registration',
        name: { en: 'Online services account' },
        description: {
          en: "Gives you access to your claim, your business's WorkSafeBC account or your provider account.",
        },
      },
      {
        type: 'information',
        name: { en: 'Claim, insurance or payment information' },
        description: { en: 'What you can see depends on your account type and the access you were given.' },
      },
    ],
    contactPoint: [
      {
        hasTelephone: '604-276-3135',
        hasEmail: 'ehelp@worksafebc.com',
        contactPage: 'https://www.worksafebc.com/en/contact-us',
        openingHours: { en: 'Monday to Friday, 7 a.m. to 6 p.m.' },
        sdg: {
          purpose: { en: 'Technical support, Lower Mainland' },
        },
      },
      {
        hasTelephone: '1-888-855-2477',
        openingHours: { en: 'Monday to Friday, 7 a.m. to 6 p.m.' },
        sdg: {
          purpose: { en: 'Technical support, toll-free in Canada' },
        },
      },
      {
        hasTelephone: '604-231-8888',
        openingHours: { en: 'Monday to Friday, 8 a.m. to 6 p.m.' },
        sdg: {
          purpose: { en: 'Claims, Lower Mainland' },
        },
      },
      {
        hasTelephone: '1-888-967-5377',
        openingHours: { en: 'Monday to Friday, 8 a.m. to 6 p.m.' },
        sdg: {
          purpose: { en: 'Claims, toll-free in Canada' },
        },
      },
      {
        hasTelephone: '604-244-6181',
        openingHours: { en: 'Monday to Friday, 8:30 a.m. to 4:30 p.m.' },
        sdg: {
          purpose: { en: 'Employer Service Centre, Lower Mainland' },
        },
      },
      {
        hasTelephone: '1-888-922-2768',
        openingHours: { en: 'Monday to Friday, 8:30 a.m. to 4:30 p.m.' },
        sdg: {
          purpose: { en: 'Employer Service Centre, toll-free in Canada' },
        },
      },
    ],
    hasLegalResource: [
      {
        name: { en: 'Workers Compensation Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/19001_00',
      },
    ],
    sdg: {
      answers: {
        holdsRequirement: 'listed',
        hasInputType: 'listed',
      },
    },
  },
};
