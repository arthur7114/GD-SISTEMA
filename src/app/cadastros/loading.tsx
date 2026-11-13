import { ListPageSkeleton } from "@/components/ds/PageSkeletons"

export default function Loading() {
  return <ListPageSkeleton action={false} columns={5} />
}
