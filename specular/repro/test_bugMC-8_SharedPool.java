// MC-8, admissibility: can AsyncStorage 2.2.0 on Android leave a write unanswered,
// with no error, while the process keeps running?
//
// Real code under test (nothing is modified):
//   - com.reactnativecommunity.asyncstorage.SerialExecutor, compiled from the installed package;
//   - android.os.AsyncTask.THREAD_POOL_EXECUTOR, from the AOSP framework jar on the class path.
// AsyncStorageModule wires exactly these two together unless the app sets
// AsyncStorage_dedicatedExecutor (AsyncStorageModule.java:51-58, build.gradle: default false).
//
// The blocked jobs stand for ANOTHER library's long-running AsyncTasks. This program does
// NOT show that TrainTrack ships such a library: it shows what happens to a write if one does.
import com.reactnativecommunity.asyncstorage.SerialExecutor;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

public class SharedPoolProbe {
  static final int WAIT_S = Integer.getInteger("waitSeconds", 9);

  /** Submits one "multiSet" and reports whether its callback ran within `seconds`. */
  static CountDownLatch write(Executor storage) {
    CountDownLatch answered = new CountDownLatch(1);
    storage.execute(answered::countDown);
    return answered;
  }

  public static void main(String[] args) throws Exception {
    String api = args[0];
    Executor shared = android.os.AsyncTask.THREAD_POOL_EXECUTOR;
    System.out.println("[" + api + "] cpus=" + Runtime.getRuntime().availableProcessors() + " pool=" + shared);

    boolean control = write(new SerialExecutor(shared)).await(5, TimeUnit.SECONDS);
    System.out.println("[" + api + "] idle pool: write answered=" + control);

    // The number of blocked jobs on either side of each version's limit (4 CPUs).
    for (int blocked : api.equals("api28") ? new int[] {2, 3, 4} : new int[] {20, 24, 25}) {
      CountDownLatch release = new CountDownLatch(1);
      CountDownLatch finished = new CountDownLatch(blocked);
      AtomicInteger running = new AtomicInteger();
      for (int i = 0; i < blocked; i += 1) {
        shared.execute(() -> {
          running.incrementAndGet();
          try { release.await(); } catch (InterruptedException e) { /* ends */ }
          finished.countDown();
        });
      }
      Thread.sleep(300);
      String thrown = "none";
      CountDownLatch answer = null;
      try { answer = write(new SerialExecutor(shared)); } catch (Throwable t) { thrown = t.toString(); }
      boolean soon = answer != null && answer.await(1, TimeUnit.SECONDS);
      boolean later = soon || (answer != null && answer.await(WAIT_S, TimeUnit.SECONDS));
      boolean dedicated = write(new SerialExecutor(Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r); t.setDaemon(true); return t; }))).await(1, TimeUnit.SECONDS);
      release.countDown();
      finished.await(10, TimeUnit.SECONDS);
      boolean afterRelease = answer != null && answer.await(5, TimeUnit.SECONDS);
      System.out.println("[" + api + "] blocked jobs=" + blocked + " (running " + running.get() + ")"
          + ": answered within " + (1 + WAIT_S) + "s=" + later + ", error thrown=" + thrown
          + ", with dedicated executor=" + dedicated + ", answered once the jobs end=" + afterRelease);
    }
    System.exit(0);
  }
}
