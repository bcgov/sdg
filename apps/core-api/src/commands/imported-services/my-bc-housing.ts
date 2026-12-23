import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const myBcHousing: ImportedService = {
  id: '1881bd05-268a-43d6-ac7c-b198cfcb2606',
  content: {
    name: { en: 'My BC Housing' },
    description: {
      en: 'Manage an existing Secondary Suite Incentive Program application or loan with BC Housing. The program stopped taking new applications on March 31, 2025. BC Housing will honour existing pre-approvals and mortgages.\n\nThe program gave homeowners a forgivable loan for half the cost of building a new secondary suite, up to $40,000. In return, the suite must be rented below market rates for at least 5 years.\n\nIf you already have a file, you can use the site to:\n- check the status of your application\n- upload documents and read messages\n- declare that construction is complete\n- submit your annual declaration\n- request a payout of your loan\n\nIf you call BC Housing with questions, select option 3.',
    },
    hasCompetentAuthority: [ORGANIZATIONS.bcHousingManagementCommission],
    addressee: ['everyone'],
    spatial: ['british-columbia'],
    isGroupedBy: ['building-or-renovating'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Log in to manage your existing application or loan.' },
        sdg: { accessURL: 'https://www.bchousing.org/ssip' },
      },
      {
        type: 'online',
        description: { en: 'Read the program rules and common questions.' },
        sdg: { accessURL: 'https://www.bchousing.org/housing-assistance/secondary-suite' },
      },
      {
        type: 'online',
        description: { en: 'Get guides and videos on using the site.' },
        sdg: { accessURL: 'https://www.bchousing.org/housing-assistance/secondary-suite/SSIP-portal-resources' },
      },
    ],
    holdsRequirement: [
      {
        type: 'other',
        description: {
          en: 'You must already have an application, pre-approval or loan with the program. New applications are closed.',
        },
      },
      {
        type: 'residency',
        description: { en: 'To have your loan forgiven, the property must stay your principal residence.' },
      },
      {
        type: 'other',
        description: {
          en: 'To have your loan forgiven, you must rent out the suite for at least 10 months of each year, at or below the rent limit BC Housing sets.',
        },
      },
      {
        type: 'family-or-relationship',
        description: { en: 'Your tenant cannot be your spouse, child, parent or sibling.' },
      },
    ],
    hasInputType: [
      {
        description: { en: 'You need this to log in.' },
        sdg: { customName: { en: 'BC Services Card login' } },
      },
      {
        description: { en: 'Submit the permit from your municipality once construction is complete.' },
        sdg: { customName: { en: 'Occupancy permit' } },
      },
      {
        description: { en: 'Needed before you can receive the loan.' },
        sdg: { customName: { en: 'Proof of construction costs' } },
      },
      {
        description: { en: 'Needed each year during your mortgage term. The form shows which files to attach.' },
        sdg: { customName: { en: 'Supporting files for your annual declaration' } },
      },
    ],
    hasCost: [
      {
        hasValue: 2000,
        description: {
          en: "BC Housing's legal costs. They are added to your loan and forgiven along with it if you meet the program rules.",
        },
      },
      {
        description: { en: 'You pay your own lawyer or notary to complete and register the mortgage.' },
      },
      {
        description: {
          en: 'If you stop meeting the program rules, you must repay the rest of the loan plus interest.',
        },
      },
    ],
    produces: [
      {
        type: 'payment-or-benefit',
        name: { en: 'Forgivable loan' },
        description: { en: '20% is forgiven each year for 5 years if you meet all the program rules.' },
      },
    ],
    contactPoint: [
      {
        hasTelephone: '1-877-757-2577',
        contactPage: 'https://www.bchousing.org/housing-assistance/secondary-suite',
        sdg: {
          purpose: { en: 'Program questions, toll-free (select option 3)' },
        },
      },
      {
        hasTelephone: '604-439-4727',
        sdg: {
          purpose: { en: 'Program questions, local number (select option 3)' },
        },
      },
    ],
    hasLegalResource: [
      {
        name: { en: 'Residential Tenancy Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/02078_01',
      },
      {
        name: { en: 'Homeowner Protection Act' },
        url: 'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/98031_01',
      },
    ],
    sdg: {
      answers: {
        holdsRequirement: 'listed',
        hasInputType: 'listed',
        hasCost: 'listed',
      },
    },
  },
};
