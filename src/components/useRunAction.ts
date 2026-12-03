import { useNavigate } from 'react-router-dom'
import { familyReplyText, type ActionItem } from '../lib/actions'
import { useAppStore } from '../store/AppStore'
import { useToast } from './Toast'

/** Runs a briefing / assist action for real, then confirms it with a toast. */
export function useRunAction() {
  const store = useAppStore()
  const navigate = useNavigate()
  const { toast } = useToast()

  return (item: ActionItem) => {
    const { action, patient } = item
    switch (action.type) {
      case 'reply': {
        store.replyToFamily(patient.id, familyReplyText(patient))
        toast(`Reply sent to ${patient.name.split(' ')[0]}'s family. Reply time recorded.`)
        break
      }
      case 'escalateStep':
        store.escalateOrderStep(action.orderId)
        toast('Escalated. A follow-up task is in Today for tomorrow.')
        break
      case 'escalateTask':
        store.escalateTask(action.taskId)
        toast('Escalated. A follow-up task is in Today for tomorrow.')
        break
      case 'sendReferral':
        store.sendReferral(action.referralId)
        toast(`Referral sent to the home health agency for ${patient.name}.`)
        break
      case 'mergeMeds':
        store.mergeMedList(patient.id)
        toast(`${patient.name}'s med list merged into one checked list.`)
        break
      case 'openReferral':
        navigate(`/patients/${patient.id}/referral`)
        break
    }
  }
}
