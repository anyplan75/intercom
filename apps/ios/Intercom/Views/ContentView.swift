import SwiftUI

struct ContentView: View {
    @EnvironmentObject private var controller: IntercomController

    var body: some View {
        ZStack {
            IntercomTheme.bg.ignoresSafeArea()
            if controller.joined {
                RoomView()
            } else {
                JoinView()
            }
        }
    }
}
