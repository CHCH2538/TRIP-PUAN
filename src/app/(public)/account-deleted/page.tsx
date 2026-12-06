import { AccountDeleted } from "@/app/(app)/account/_components/account-deleted";

// SUC-54: where deleting the account lands. Public: the person is signed out by now. Holds nothing about anyone.
export default function AccountDeletedPage() {
  return <AccountDeleted signInHref="/sign-in" />;
}
