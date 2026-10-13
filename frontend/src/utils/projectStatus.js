/**
 * Project Status & Timeline Helpers
 * 
 * Rules:
 * - If terminal / explicit status ('Completed', 'Approved', 'Rejected'): keep existing status.
 * - If start_date is not set: default to existing status or 'Pending'.
 * - If start_date > today (not yet reached current date): status is 'Pending'.
 * - If start_date <= today (matches current date or past start date): status is 'In Progress'.
 */

export function getLocalDateString(d = new Date()) {
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

      export function resolveProjectStatus(status, startDate) {
        if (['Completed', 'Approved', 'Rejected'].includes(status)) {
          return status
        }

        if (!startDate) {
          return status || 'Pending'
        }

        const today = getLocalDateString()
        const sDate = typeof startDate === 'string' ? startDate.split('T')[0] : getLocalDateString(new Date(startDate))

        if (sDate <= today) {
          return 'In Progress'
        } else {
          return 'Pending'
        }
      }

