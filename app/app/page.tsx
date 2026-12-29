import FinanceApp from '@/components/FinanceApp';
import FirebaseErrorBoundary from '@/components/FirebaseErrorBoundary';

export default function AppPortalPage() {
  return (
    <FirebaseErrorBoundary>
      <FinanceApp />
    </FirebaseErrorBoundary>
  );
}
