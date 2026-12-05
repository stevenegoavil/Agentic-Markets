import { Routes, Route, NavLink } from 'react-router-dom';
import BountiesPage from '@/pages/BountiesPage';
import BountyPage from '@/pages/BountyPage';
import ContractsPage from '@/pages/ContractsPage';
import TransactionsPage from '@/pages/TransactionsPage';
import WalletBar from '@/components/WalletBar';

const link = ({ isActive }) => `text-xs uppercase tracking-wide ${isActive ? 'text-foreground' : 'text-muted-foreground'}`;

export default function App() {
  return (
    <div className="max-w-3xl mx-auto px-6 py-10">
      <header className="mb-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-serif text-foreground">CrunchesAudit</h1>
            <p className="text-xs uppercase tracking-wide text-muted-foreground -mt-1">
              Pay-on-proof smart contract audits · Tachi Signet
            </p>
          </div>
          <WalletBar />
        </div>
        <nav className="flex gap-5 mt-5 pt-3 border-t">
          <NavLink to="/" end className={link}>Bounties</NavLink>
          <NavLink to="/contracts" className={link}>Contracts</NavLink>
          <NavLink to="/transactions" className={link}>Transactions</NavLink>
        </nav>
      </header>
      <Routes>
        <Route path="/" element={<BountiesPage />} />
        <Route path="/bounty/:id" element={<BountyPage />} />
        <Route path="/contracts" element={<ContractsPage />} />
        <Route path="/transactions" element={<TransactionsPage />} />
      </Routes>
      <footer className="mt-12 pt-6 border-t text-xs text-muted-foreground">
        Reads are live from Tachi Signet and need no wallet. Writes use a demo wallet signed in the browser.
      </footer>
    </div>
  );
}
