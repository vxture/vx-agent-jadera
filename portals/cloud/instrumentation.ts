/** Optional host runner. State, deduplication, leases, recovery and events live
 * in R2 PostgreSQL; Redis holds only protected credential wake references. */
export async function register(){
 if(process.env.NEXT_RUNTIME==='nodejs'){
  const {startOfficeRunner,startTenderRunner,startDeliveryRunner}=await import('./server/office-runner');startOfficeRunner();startTenderRunner();startDeliveryRunner();
 }
}
