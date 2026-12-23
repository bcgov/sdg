import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const naturalResourcesPermitConnectService: ImportedService = {
  id: '390bac6a-8bf0-43e5-8a1f-64ad1368e3e4',
  content: {
    name: { en: 'Natural Resources Permit Connect Service' },
    description: {
      en: 'The Permit Connect Navigator Service helps you with the provincial natural resource permits you need for a housing, connectivity or electrification project. You register your project online, then work with a navigator, a staff member who guides you through the process.\n\nA navigator can:\n- help you find out which provincial permits you may need\n- help you work out the order to apply in\n- answer questions before and after you apply\n- give you updates on your applications\n- coordinate projects that need more than one permit\n\nThis service does not replace the permits themselves. You may also need permits from your local government.',
    },
    hasCompetentAuthority: [ORGANIZATIONS.ministryOfWaterLandAndResourceStewardship],
    addressee: ['businesses'],
    spatial: ['british-columbia'],
    isGroupedBy: ['building-or-renovating'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Read about the service and open the navigator portal to register your project.' },
        sdg: {
          accessURL:
            'https://www2.gov.bc.ca/gov/content/industry/natural-resource-use/natural-resource-permits/permit-connect-bc',
        },
      },
      {
        type: 'online',
        description: { en: 'See the provincial permits that housing projects often need.' },
        sdg: {
          accessURL:
            'https://www2.gov.bc.ca/gov/content/industry/natural-resource-use/natural-resource-permits/permit-connect-bc/permit-connect-bc-housing',
        },
      },
      {
        type: 'phone',
        description: { en: 'Call 1-844-687-4644 to ask a navigator about your project.' },
      },
      {
        type: 'email',
        description: { en: 'Email navigator.service@gov.bc.ca to ask a navigator about your project.' },
      },
    ],
    holdsRequirement: [
      {
        type: 'other',
        description: {
          en: 'Your project must be a housing, connectivity or electrification project that may need provincial natural resource permits.',
        },
      },
      {
        type: 'other',
        description: {
          en: 'New applications for wind and solar projects and the North Coast Transmission Line go to the BC Energy Regulator instead.',
        },
      },
    ],
    hasInputType: [
      {
        description: { en: 'One way to log in to the navigator portal.' },
        sdg: { customName: { en: 'BC Services Card account' } },
      },
      {
        description: { en: 'Another way to log in to the navigator portal.' },
        sdg: { customName: { en: 'BCeID account' } },
      },
      {
        description: {
          en: 'The project intake form asks for geographic coordinates and other details about your project.',
        },
        sdg: { customName: { en: 'Project location and details' } },
      },
    ],
    produces: [
      {
        type: 'information',
        name: { en: 'Help from a navigator' },
        description: {
          en: 'Guidance on which permits you may need, the order to apply in and the status of your applications.',
        },
      },
      {
        type: 'record-or-document',
        name: { en: 'Location report' },
        description: { en: 'Shows permit information for the area of your project.' },
      },
    ],
    contactPoint: [
      {
        hasTelephone: '1-844-687-4644',
        hasEmail: 'navigator.service@gov.bc.ca',
        contactPage:
          'https://www2.gov.bc.ca/gov/content/industry/natural-resource-use/natural-resource-permits/permit-connect-bc/permit-connect-bc-housing',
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
